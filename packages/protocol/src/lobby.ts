import { z } from 'zod';
import { errorSchema } from './errors.js';

/**
 * Lobby contract (Socket.io). Messages are named events whose payloads are validated by these
 * schemas. A player is identified by their account (from the JWT), so reconnects re-attach to the
 * same seat and a second device shares one seat.
 */

export const lobbyStatus = z.enum(['waiting', 'starting', 'started']);
export type LobbyStatus = z.infer<typeof lobbyStatus>;

export const roomVisibility = z.enum(['public', 'private']);
export type RoomVisibility = z.infer<typeof roomVisibility>;

export const lobbyPlayer = z.object({
  accountId: z.string(),
  displayName: z.string(),
  nation: z.string().nullable(),
  ready: z.boolean(),
  /** False while every device of this account is disconnected (seat is held during the grace window). */
  connected: z.boolean(),
  isHost: z.boolean(),
  /** A filler bot (auto-ready, auto-nation) — not a real account. */
  isBot: z.boolean(),
});
export type LobbyPlayer = z.infer<typeof lobbyPlayer>;

export const lobbyRoom = z.object({
  id: z.string(),
  name: z.string(),
  status: lobbyStatus,
  players: z.array(lobbyPlayer),
  minPlayers: z.number().int(),
  maxPlayers: z.number().int(),
  /** Private rooms are hidden from the public list — joinable only by code/invite. */
  visibility: roomVisibility,
  /** Auto-start once everyone is ready (no host click needed). */
  autostart: z.boolean(),
  /** Seconds left in the auto-start countdown while `status === 'starting'`, else null. */
  countdown: z.number().int().nullable(),
});
export type LobbyRoom = z.infer<typeof lobbyRoom>;

export const roomSummary = z.object({
  id: z.string(),
  name: z.string(),
  playerCount: z.number().int(),
  maxPlayers: z.number().int(),
  status: lobbyStatus,
});
export type RoomSummary = z.infer<typeof roomSummary>;

// --- Client -> Server events -------------------------------------------------
export const C2S = {
  orders: 'campaign.orders',
  create: 'lobby.create',
  join: 'lobby.join',
  leave: 'lobby.leave',
  pickNation: 'lobby.pickNation',
  ready: 'lobby.ready',
  start: 'lobby.start',
  getState: 'lobby.getState',
  quickMatch: 'lobby.quickMatch', // join an open public room or create one ("play now")
  addBot: 'lobby.addBot', // host fills a seat with a bot
  removeBot: 'lobby.removeBot',
  setVisibility: 'lobby.setVisibility', // host toggles public/private
  setAutostart: 'lobby.setAutostart', // host toggles auto-start
} as const;

export const createPayload = z.object({
  name: z.string().max(40).optional(),
  visibility: roomVisibility.optional(),
  autostart: z.boolean().optional(),
});
export const joinPayload = z.object({ roomId: z.string() });
export const leavePayload = z.object({}).strict();
export const pickNationPayload = z.object({ nation: z.string().nullable() });
export const readyPayload = z.object({ ready: z.boolean() });
export const startPayload = z.object({}).strict();
export const getStatePayload = z.object({}).strict();
export const quickMatchPayload = z.object({}).strict();
export const addBotPayload = z.object({}).strict();
export const removeBotPayload = z.object({ accountId: z.string() });
export const setVisibilityPayload = z.object({ visibility: roomVisibility });
export const setAutostartPayload = z.object({ autostart: z.boolean() });

export type CreatePayload = z.infer<typeof createPayload>;
export type JoinPayload = z.infer<typeof joinPayload>;
export type PickNationPayload = z.infer<typeof pickNationPayload>;
export type ReadyPayload = z.infer<typeof readyPayload>;
export type SetVisibilityPayload = z.infer<typeof setVisibilityPayload>;
export type SetAutostartPayload = z.infer<typeof setAutostartPayload>;

// --- Server -> Client events -------------------------------------------------
export const S2C = {
  campaign: 'campaign.view',
  rooms: 'lobby.rooms',
  state: 'lobby.state',
  started: 'lobby.started',
  error: 'lobby.error',
} as const;

export const roomsEvent = z.object({ rooms: z.array(roomSummary) });
export const stateEvent = z.object({ room: lobbyRoom.nullable() });
export const startedEvent = z.object({ roomId: z.string(), sessionId: z.string() });
export const errorEvent = errorSchema;

export type RoomsEvent = z.infer<typeof roomsEvent>;
export type StateEvent = z.infer<typeof stateEvent>;
export type StartedEvent = z.infer<typeof startedEvent>;

const cell = z.string().regex(/^-?\d{1,3},\d{1,3}$/);
export const ordersPayload = z.object({
  session: z.string().min(1).max(64), year: z.number().int().min(1).max(8),
  plan: z.object({
    development: z.object({kind:z.enum(['found','base','aa','port','stateOil','concession','charter','charterAlt']),at:cell}).nullable(),
    move: z.object({kind:z.enum(['march','fly','sail']),at:cell}).nullable()
  }).nullable(),
});
