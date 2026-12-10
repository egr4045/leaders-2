import { botPlan, planError, resolveYear, type NationId, type CampaignView } from '@civa/sim-core/campaign';
/**
 * Lobby transport: a Socket.io server over an HTTP server (with a /health route). Authenticates
 * each socket with a JWT, then binds it to the player's **account** — so a reconnecting socket
 * re-attaches to the same seat, a second device shares one seat, and a brief disconnect holds the
 * seat for a grace window. Game logic lives in ./lobby; this layer wires events + broadcasts.
 */
import { createServer, type Server as HttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server as IOServer, type Socket } from 'socket.io';
import { ContractError, lobby } from '@civa/protocol';
import type { AuthCore } from '@civa/auth-core';
import type { Logger } from '@civa/shared-types';
import type { ZodType } from 'zod';
import type { LobbyStore, RoomRecord } from './store.js';
import * as L from './lobby.js';

interface SocketData {
  accountId: string;
  displayName: string;
}

export interface LobbyDeps {
  readonly auth: AuthCore;
  readonly store: LobbyStore;
  readonly logger: Logger;
  readonly corsOrigin: string;
  readonly graceMs: number;
  readonly autostartMs: number;
}

export interface LobbyServer {
  httpServer: HttpServer;
  io: IOServer;
}

const parse = <T>(schema: ZodType<T>, raw: unknown): T => {
  const r = schema.safeParse(raw ?? {});
  if (!r.success) throw new ContractError('validation', 'invalid payload');
  return r.data;
};

export const createLobbyServer = (deps: LobbyDeps): LobbyServer => {
  const httpServer = createServer((req, res) => {
    if (req.url === '/health' || req.url === '/ready') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ status: 'ok', service: 'lobby' }));
      return;
    }
    // Live player count for the orchestrator's idle reaper (connected sockets to this game).
    if (req.url === '/metrics') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ players: io.engine.clientsCount }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  const io = new IOServer(httpServer, { cors: { origin: deps.corsOrigin, methods: ['GET', 'POST'] } });

  // --- Auth: bind each socket to an account via its access token ---------
  io.use((socket, next) => {
    const token = (socket.handshake.auth as { token?: string }).token;
    if (!token) {
      next(new Error('unauthorized'));
      return;
    }
    void deps.auth
      .verify(token)
      .then((claims) => {
        if (claims.typ !== 'access') {
          next(new Error('unauthorized'));
          return;
        }
        (socket.data as SocketData).accountId = claims.sub;
        (socket.data as SocketData).displayName = claims.name;
        next();
      })
      .catch(() => next(new Error('unauthorized')));
  });

  // Public room list — private rooms are hidden (joinable only by code/invite).
  const rooms = () => deps.store.list().filter((r) => r.visibility === 'public').map(L.toSummary);
  const broadcastRooms = () => io.emit(lobby.S2C.rooms, { rooms: rooms() });
  const sendCampaign = (room: RoomRecord) => {
    if (!room.campaign || !room.orders || !room.sessionId) return;
    for (const p of room.players.values()) {
      if (!p.nation || p.isBot) continue;
      const view: CampaignView = { session: room.sessionId, game: room.campaign,
        ready: Object.keys(room.orders) as NationId[], mine: room.orders[p.nation as NationId] ?? null };
      for (const id of p.sockets) io.to(id).emit(lobby.S2C.campaign, view);
    }
  };
  const settle = (room: RoomRecord) => {
    const game=room.campaign, plans=room.orders;
    if (!game || !plans || game.finished) return;
    const humans=[...room.players.values()].filter(p=>!p.isBot);
    if (!humans.length || !humans.every(p=>plans[p.nation as NationId])) return;
    for (const f of game.factions) if (!plans[f.nation]) plans[f.nation]=botPlan(game,f);
    room.campaign=resolveYear(game,plans);
    room.orders={};
  };
  const broadcastRoom = (room: RoomRecord) => {
    if (!deps.store.get(room.id)) return;
    settle(room);
    io.to(room.id).emit(lobby.S2C.state, { room: L.toWire(room) });
    sendCampaign(room);
  };

  /**
   * Keep the auto-start countdown in sync with readiness. When a room becomes fully ready it enters
   * `starting` and a timer fires the start; if readiness drops first, the countdown is cancelled.
   */
  const reconcileAutostart = (room: RoomRecord) => {
    if (!deps.store.get(room.id)) return; // room was removed
    if (room.autostart && room.status === 'waiting' && L.canStart(room)) {
      room.status = 'starting';
      room.countdown = Math.ceil(deps.autostartMs / 1000);
      room.startTimer = setTimeout(() => {
        const live = deps.store.get(room.id);
        if (!live || live.status !== 'starting') return;
        L.beginGame(live, randomUUID());
        broadcastRoom(live);
        broadcastRooms();
        io.to(live.id).emit(lobby.S2C.started, { roomId: live.id, sessionId: live.sessionId! });
      }, deps.autostartMs);
      broadcastRoom(room);
    } else if (room.status === 'starting' && (!room.autostart || !L.canStart(room))) {
      if (room.startTimer) clearTimeout(room.startTimer);
      delete room.startTimer;
      delete room.countdown;
      room.status = 'waiting';
      broadcastRoom(room);
    }
  };
  const sendMyState = (socket: Socket) => {
    const room = deps.store.roomOfAccount((socket.data as SocketData).accountId);
    socket.emit(lobby.S2C.state, { room: room ? L.toWire(room) : null });
  };

  io.on('connection', (socket) => {
    const { accountId, displayName } = socket.data as SocketData;
    deps.logger.info('connect', { accountId, socket: socket.id });

    // Re-attach to an existing seat (reconnect / multi-device).
    const existing = deps.store.roomOfAccount(accountId);
    if (existing) {
      const player = existing.players.get(accountId)!;
      if (player.graceTimer) {
        clearTimeout(player.graceTimer);
        delete player.graceTimer;
      }
      player.sockets.add(socket.id);
      void socket.join(existing.id);
      broadcastRoom(existing);
    }
    socket.emit(lobby.S2C.rooms, { rooms: rooms() });
    sendMyState(socket);

    const guard = (fn: () => void) => {
      try {
        fn();
      } catch (err) {
        if (err instanceof ContractError) socket.emit(lobby.S2C.error, err.toProtocol());
        else {
          deps.logger.error('handler', { err: String(err) });
          socket.emit(lobby.S2C.error, { code: 'internal', message: 'internal error' });
        }
      }
    };

    /** Attach this socket to `room`, broadcast it + the previous room (if the player switched). */
    const enter = (room: RoomRecord, prev: RoomRecord | undefined) => {
      room.players.get(accountId)?.sockets.add(socket.id);
      void socket.join(room.id);
      if (prev && prev.id !== room.id) {
        void socket.leave(prev.id);
        broadcastRoom(prev);
      }
      broadcastRoom(room);
      broadcastRooms();
      reconcileAutostart(room);
    };

    socket.on(lobby.C2S.create, (raw) =>
      guard(() => {
        const prev = deps.store.roomOfAccount(accountId);
        const p = parse(lobby.createPayload, raw);
        enter(L.createRoom(deps.store, accountId, displayName, p), prev);
      }),
    );
    socket.on(lobby.C2S.join, (raw) =>
      guard(() => {
        const prev = deps.store.roomOfAccount(accountId);
        const p = parse(lobby.joinPayload, raw);
        enter(L.joinRoom(deps.store, accountId, displayName, p.roomId), prev);
      }),
    );
    socket.on(lobby.C2S.quickMatch, () =>
      guard(() => {
        const prev = deps.store.roomOfAccount(accountId);
        enter(L.quickMatch(deps.store, accountId, displayName), prev);
      }),
    );
    socket.on(lobby.C2S.leave, () =>
      guard(() => {
        const left = L.leaveRoom(deps.store, accountId);
        if (left) {
          void socket.leave(left.id);
          broadcastRoom(left);
          reconcileAutostart(left);
        }
        broadcastRooms();
        sendMyState(socket);
      }),
    );
    socket.on(lobby.C2S.pickNation, (raw) =>
      guard(() => {
        const room = L.pickNation(deps.store, accountId, parse(lobby.pickNationPayload, raw).nation);
        broadcastRoom(room);
        reconcileAutostart(room);
      }),
    );
    socket.on(lobby.C2S.ready, (raw) =>
      guard(() => {
        const room = L.setReady(deps.store, accountId, parse(lobby.readyPayload, raw).ready);
        broadcastRoom(room);
        reconcileAutostart(room);
      }),
    );
    socket.on(lobby.C2S.addBot, () =>
      guard(() => {
        const room = L.addBot(deps.store, accountId);
        broadcastRoom(room);
        broadcastRooms();
        reconcileAutostart(room);
      }),
    );
    socket.on(lobby.C2S.removeBot, (raw) =>
      guard(() => {
        const room = L.removeBot(deps.store, accountId, parse(lobby.removeBotPayload, raw).accountId);
        broadcastRoom(room);
        broadcastRooms();
        reconcileAutostart(room);
      }),
    );
    socket.on(lobby.C2S.setVisibility, (raw) =>
      guard(() => {
        const room = L.setVisibility(deps.store, accountId, parse(lobby.setVisibilityPayload, raw).visibility);
        broadcastRoom(room);
        broadcastRooms();
      }),
    );
    socket.on(lobby.C2S.setAutostart, (raw) =>
      guard(() => {
        const room = L.setAutostart(deps.store, accountId, parse(lobby.setAutostartPayload, raw).autostart);
        broadcastRoom(room);
        reconcileAutostart(room);
      }),
    );
    socket.on(lobby.C2S.start, () =>
      guard(() => {
        const room = L.startRoom(deps.store, accountId, randomUUID());
        broadcastRoom(room);
        broadcastRooms();
        io.to(room.id).emit(lobby.S2C.started, { roomId: room.id, sessionId: room.sessionId! });
      }),
    );
    socket.on(lobby.C2S.orders, (raw) => guard(() => {
      const room=deps.store.roomOfAccount(accountId);
      const n=room?.players.get(accountId)?.nation as NationId | undefined;
      const p=parse(lobby.ordersPayload,raw);
      if(!n || !room?.campaign || !room.orders || room.sessionId!==p.session || room.campaign.year!==p.year || room.campaign.finished)
        throw new ContractError('conflict','Этот ход уже завершён.');
      if(p.plan){
        const err=planError(room.campaign,n,p.plan);
        if(err)throw new ContractError('illegal_action',err);
        room.orders[n]=p.plan;
      } else delete room.orders[n];
      settle(room);
      sendCampaign(room);
    }));
    socket.on(lobby.C2S.getState, () => {
      sendMyState(socket);
      const room=deps.store.roomOfAccount(accountId);
      if (room) sendCampaign(room);
    });

    socket.on('disconnect', () => {
      const room = deps.store.roomOfAccount(accountId);
      const player = room?.players.get(accountId);
      if (!room || !player) return;
      player.sockets.delete(socket.id);
      if (player.sockets.size > 0) return; // another device still connected — seat unaffected
      // Hold the seat briefly, then drop it if no device returns (correct reconnect).
      player.graceTimer = setTimeout(() => {
        const left = L.leaveRoom(deps.store, accountId);
        if (left) {
          broadcastRoom(left);
          reconcileAutostart(left);
        }
        broadcastRooms();
      }, deps.graceMs);
      broadcastRoom(room); // mark disconnected
    });
  });

  return { httpServer, io };
};
