import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { hexesInRange, hexToPixel, hexKey, pixelToHex, type Hex } from '@civa/hex-core';
import type { ResourceKind } from '@civa/shared-types';
import { useClientStore, type MapMode } from '../state/clientStore.js';
import { board, nations, nationInfo, AA_RADIUS } from '@civa/sim-core/campaign';
import { useCampaign } from '../state/campaignStore.js';
import { HEX_SIZE } from './earthAtlas.js';
import { atlasHeight, atlasWidth, paintAtlas, project, SEA_COLOR } from './earthAtlas.js';
import { biomeColor, hexPolyPoints, mapColors } from './hexRender.js';

let sheets: ReturnType<typeof paintAtlas> | undefined;
const atlasLabels = [
  { text: 'СЕВЕРНАЯ\nАМЕРИКА', lon: -103, lat: 53 },
  { text: 'ЮЖНАЯ\nАМЕРИКА', lon: -59, lat: -12 },
  { text: 'ЕВРОПА', lon: 22, lat: 54 },
  { text: 'АФРИКА', lon: 21, lat: 2 },
  { text: 'АЗИЯ', lon: 88, lat: 51 },
  { text: 'АВСТРАЛИЯ', lon: 134, lat: -25 },
  { text: 'Тихий океан', lon: -137, lat: -8, ocean: true },
  { text: 'Атлантический\nокеан', lon: -39, lat: 22, ocean: true },
  { text: 'Индийский океан', lon: 76, lat: -22, ocean: true },
];
const countryLabels = [
  { text: 'США', lon: -103, lat: 39 },
  { text: 'Бразилия', lon: -53, lat: -8 },
  { text: 'Германия', lon: 9, lat: 49 },
  { text: 'Россия', lon: 99, lat: 62 },
  { text: 'Индия', lon: 78, lat: 23 },
  { text: 'Япония', lon: 144, lat: 37 },
  { text: 'Египет', lon: 29, lat: 26 },
  { text: 'Китай', lon: 102, lat: 37 },
];

const RESOURCE_GLYPH: Partial<Record<ResourceKind, string>> = {
  fuel: '⛽',
  materials: '🧱',
  food: '🌾',
};

interface SceneHandles {
  apply: (mode: MapMode, fog: boolean) => void;
  select: (hex: Hex | null) => void;
  zoom: (factor: number) => void;
  fit: () => void;
}

interface PixiMapProps {
  /** Assembly phase locks the map: no interaction. */
  locked?: boolean;
}

/**
 * Overview geography and playable tiles share a projection. Zoom reveals tactical detail,
 * while mode and visibility switches update the existing scene.
 */
export const PixiMap = ({ locked = false }: PixiMapProps): JSX.Element => {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneHandles | null>(null);
  const selectHex = useClientStore((s) => s.selectHex);
  const selectedHex = useClientStore((s) => s.selectedHex);
  const mapMode = useClientStore((s) => s.mapMode);
  const fog = useClientStore((s) => s.fog);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const app = new Application();
    let cleanupScene = () => {};
    let initialized = false;
    let disposed = false;

    app
      .init({ resizeTo: host, backgroundColor: SEA_COLOR, antialias: true, autoDensity: true })
      .then(() => {
        if (disposed) {
          safeDestroy(app);
          return;
        }
        initialized = true;
        host.appendChild(app.canvas);
        const scene = mountScene(app, { locked, onSelect: selectHex });
        sceneRef.current = scene.handles;
        cleanupScene = scene.cleanup;
      })
      .catch((err) => console.error('[PixiMap] init failed', err));

    return () => {
      disposed = true;
      sceneRef.current = null;
      cleanupScene();
      if (initialized) safeDestroy(app);
    };
  }, [locked, selectHex]);

  // Toggle layers when the view mode / fog change — no scene rebuild.
  useEffect(() => {
    sceneRef.current?.apply(mapMode, fog);
  }, [mapMode, fog]);
  useEffect(() => {
    sceneRef.current?.select(selectedHex);
  }, [selectedHex]);

  return (
    <>
      <div ref={hostRef} style={{ width: '100%', height: '100%' }} />
      {!locked && (
        <div className="civa-map-zoom civa-panel" aria-label="Масштаб карты" role="group">
          <button
            title="Приблизить"
            aria-label="Приблизить"
            onClick={() => sceneRef.current?.zoom(1.6)}
          >
            +
          </button>
          <button
            title="Отдалить"
            aria-label="Отдалить"
            onClick={() => sceneRef.current?.zoom(1 / 1.6)}
          >
            −
          </button>
          <button title="Весь мир" aria-label="Весь мир" onClick={() => sceneRef.current?.fit()}>
            ⛶
          </button>
        </div>
      )}
    </>
  );
};

function mountScene(
  app: Application,
  opts: { locked: boolean; onSelect: (h: Hex | null) => void },
): { cleanup: () => void; handles: SceneHandles } {
  const cells = board().cells;
  const camera = new Container();
  app.stage.addChild(camera);
  sheets ??= paintAtlas((id) => nations.find((n) => n.iso === id)?.color);
  const atlasSprite = (canvas: HTMLCanvasElement) => {
    const sprite = new Sprite(Texture.from(canvas, true));
    sprite.texture.source.autoGenerateMipmaps = true;
    sprite.texture.source.mipmapFilter = 'linear';
    sprite.width = atlasWidth;
    sprite.height = atlasHeight;
    camera.addChild(sprite);
    return sprite;
  };
  const terrain = atlasSprite(sheets.terrain);
  const politics = atlasSprite(sheets.political);
  const tiles = new Graphics();
  const grid = new Graphics();
  const naturalResources = new Container();
  camera.addChild(tiles, grid, naturalResources);
  for (const tile of cells.values()) {
    const points = hexPolyPoints(tile.hex, HEX_SIZE);
    tiles.poly(points).fill({ color: biomeColor(tile.biome), alpha: 0.4 });
    grid.poly(points).stroke({ color: 0x223e42, width: 0.8, alpha: 0.48 });
    if (!tile.resource) continue;
    const mark = new Text({ text: RESOURCE_GLYPH[tile.resource]!, style: { fontSize: 10 } });
    mark.anchor.set(0.5);
    mark.position.copyFrom(hexToPixel(tile.hex, HEX_SIZE));
    naturalResources.addChild(mark);
  }
  const continents = new Container();
  const oceans = new Container();
  const countryNames = new Container();
  function atlasLabel(layer: Container, text: string, lon: number, lat: number, ocean = false) {
    const label = new Text({
      text,
      style: {
        fontFamily: ocean ? 'Georgia, serif' : 'Arial, sans-serif',
        fontSize: ocean ? 48 : 42,
        align: 'center',
        fontStyle: ocean ? 'italic' : 'normal',
        fontWeight: ocean ? '400' : '600',
        letterSpacing: ocean ? 1 : 2,
        fill: ocean ? 0x9abdc1 : 0x363e38,
        stroke: { color: ocean ? SEA_COLOR : 0xd4d3b6, width: 2 },
      },
    });
    label.anchor.set(0.5);
    label.position.copyFrom(project(lon, lat));
    layer.addChild(label);
  }
  for (const { text, lon, lat, ocean } of atlasLabels)
    atlasLabel(ocean ? oceans : continents, text, lon, lat, ocean);
  for (const { text, lon, lat } of countryLabels) atlasLabel(countryNames, text, lon, lat);

  const objects = new Container();
  const routes = new Graphics(),
    highlight = new Graphics(),
    selection = new Graphics();
  camera.addChild(oceans, continents, countryNames, routes, objects, highlight, selection);
  const position = (key: string) => hexToPixel(cells.get(key)!.hex, HEX_SIZE);
  const availableWidth = () =>
    app.screen.width - (!opts.locked && app.screen.width >= 780 ? 350 : 0);
  const fitScale = () =>
    Math.min(availableWidth() / atlasWidth, (app.screen.height * 0.84) / atlasHeight) * 0.98;
  let baseScale = fitScale();
  const fit = () => {
    baseScale = fitScale();
    camera.scale.set(baseScale);
    camera.position.set(
      (availableWidth() - atlasWidth * baseScale) / 2,
      (app.screen.height * (app.screen.width < 780 ? 0.6 : 1) - atlasHeight * baseScale) / 2,
    );
  };
  fit();

  let view = useClientStore.getState().mapMode;
  let fogOn = useClientStore.getState().fog;
  let pickable: string[] = [];
  const updateLayers = () => {
    const scale = camera.scale.x;
    const detail = Math.sqrt(3) * HEX_SIZE * scale >= 15;
    politics.visible = view !== 'geographic';
    tiles.visible = detail && view !== 'political';
    grid.visible = detail;
    naturalResources.visible = detail && view !== 'political' && !fogOn;
    oceans.visible = !detail;
    continents.visible = !detail && view === 'geographic';
    countryNames.visible = !detail && view !== 'geographic';
    for (const child of objects.removeChildren()) child.destroy({ children: true });
    routes.clear();
    pickable = [];
    const ui = useCampaign.getState();
    if (!ui.view) return;
    const marker = (at: string, symbol: string, color: number, label = '', small = false) => {
      const pos = position(at);
      const item = new Container();
      item.position.copyFrom(pos);
      item.scale.set(1 / scale);
      const size = small ? 7 : 10;
      const shape = new Graphics()
        .roundRect(-size, -size, size * 2, size * 2, 4)
        .fill(0x152e35)
        .stroke({ color, width: 2 });
      const icon = new Text({
        text: symbol,
        style: { fontSize: small ? 10 : 14, fill: 0xfff4df, fontFamily: 'Segoe UI Symbol, Arial' },
      });
      icon.anchor.set(0.5);
      item.addChild(shape, icon);
      if (label) {
        const t = new Text({
          text: label,
          style: {
            fontSize: 12,
            fill: 0xfff7df,
            fontWeight: '600',
            stroke: { color: 0x15313b, width: 3 },
          },
        });
        t.anchor.set(0.5, 1);
        t.y = -12;
        item.addChild(t);
      }
      objects.addChild(item);
      pickable.push(at);
    };
    for (const f of ui.view.game.factions) {
      const color = nationInfo(f.nation).color,
        own = f.nation === ui.nation;
      for (const c of f.cities) {
        if (own || !fogOn)
          for (const field of c.fields) {
            const a = position(c.at),
              b = position(field);
            if (detail || Math.hypot(a.x - b.x, a.y - b.y) * scale >= 24)
              marker(field, '⛽', color, '', true);
          }
        marker(c.at, c.at === f.army ? '⚑' : '▥', color, detail ? c.name : '');
      }
      for (const site of f.sites) {
        if (site.kind === 'aa')
          routes.poly(hexPolyPoints(cells.get(site.at)!.hex, HEX_SIZE)).stroke({ color, width: 2 });
        if (site.kind === 'aa' && (ui.showAA || detail || ui.draft.move?.kind === 'fly')) {
          const ring = new Graphics();
          for (const cell of hexesInRange(cells.get(site.at)!.hex, AA_RADIUS))
            ring.poly(hexPolyPoints(cell, HEX_SIZE)).fill({ color, alpha: 0.15 });
          objects.addChildAt(ring, 0);
        }
        marker(site.at, site.kind === 'aa' ? '◎' : site.kind === 'base' ? '★' : '⚓', color);
      }
      if (!f.cities.some((c) => c.at === f.army)) marker(f.army, '⚑', color);
      if (own && ui.draft.move) {
        const a = position(f.army),
          b = position(ui.draft.move.at);
        routes
          .moveTo(a.x, a.y)
          .lineTo(b.x, b.y)
          .stroke({ color: 0xffe092, width: 2 / scale, alpha: 0.84 });
        routes.circle(b.x, b.y, 8 / scale).stroke({ color: 0xffe092, width: 2 / scale });
      }
    }
    const dev = ui.draft.development;
    if (dev) {
      const p = position(dev.at);
      routes.circle(p.x, p.y, 14 / scale).stroke({ color: 0xffd06a, width: 2 / scale });
    }
  };
  const zoomAt = (factor: number, x: number, y: number) => {
    const next = clamp(camera.scale.x * factor, baseScale * 0.9, baseScale * 9);
    const local = camera.toLocal({ x, y });
    camera.scale.set(next);
    camera.position.set(x - local.x * next, y - local.y * next);
    updateLayers();
  };
  const onResize = () => {
    fit();
    updateLayers();
  };
  const handles: SceneHandles = {
    select: (hex) => (hex ? drawHex(selection, hex, mapColors.selection, 2.5) : selection.clear()),
    zoom: (factor) => zoomAt(factor, availableWidth() / 2, app.screen.height / 2),
    fit: onResize,
    apply: (mode, fog) => {
      view = mode;
      fogOn = fog;
      updateLayers();
    },
  };
  handles.select(useClientStore.getState().selectedHex);
  updateLayers();
  app.renderer.on('resize', onResize);
  const unsubscribe = useCampaign.subscribe((next, prev) => {
    if (next.focus && next.focus !== prev.focus) {
      const pt = position(next.focus.at),
        s = Math.max(baseScale * 3.5, 1.05);
      camera.scale.set(s);
      camera.position.set(
        availableWidth() / 2 - pt.x * s,
        app.screen.height * (app.screen.width < 780 ? 0.32 : 0.5) - pt.y * s,
      );
    }
    if (
      next.focus !== prev.focus ||
      next.view !== prev.view ||
      next.draft !== prev.draft ||
      next.showAA !== prev.showAA
    )
      updateLayers();
  });

  // --- Interaction ------------------------------------------------------
  let dragging = false;
  let moved = 0;
  let last = { x: 0, y: 0 };
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;

  const toHex = (gx: number, gy: number): Hex => {
    const local = camera.toLocal({ x: gx, y: gy });
    return pixelToHex({ x: local.x, y: local.y }, HEX_SIZE);
  };

  const onDown = (e: { global: { x: number; y: number } }) => {
    if (opts.locked) return;
    dragging = true;
    moved = 0;
    last = { x: e.global.x, y: e.global.y };
  };
  const onUp = (e: { global: { x: number; y: number } }) => {
    if (opts.locked) return;
    dragging = false;
    if (moved < 5) {
      const local = camera.toLocal(e.global);
      const at = pickable
        .map((key) => {
          const p = position(key);
          return { key, d: Math.hypot(local.x - p.x, local.y - p.y) * camera.scale.x };
        })
        .filter((p) => p.d <= 8)
        .sort((a, b) => a.d - b.d)[0];
      const h = at ? cells.get(at.key)!.hex : toHex(e.global.x, e.global.y);
      if (cells.has(hexKey(h))) opts.onSelect(h);
    }
  };
  const onMove = (e: { global: { x: number; y: number } }) => {
    if (opts.locked) return;
    if (dragging) {
      const dx = e.global.x - last.x;
      const dy = e.global.y - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      camera.position.x += dx;
      camera.position.y += dy;
      last = { x: e.global.x, y: e.global.y };
      return;
    }
    const h = toHex(e.global.x, e.global.y);
    const wh = cells.get(hexKey(h));
    if (wh) drawHex(highlight, h, mapColors.hover, 1.5, 0.6);
    else highlight.clear();
  };

  app.stage.on('pointerdown', onDown);
  app.stage.on('pointerup', onUp);
  app.stage.on('pointerupoutside', () => (dragging = false));
  app.stage.on('pointermove', onMove);

  const onWheel = (ev: WheelEvent) => {
    if (opts.locked) return;
    ev.preventDefault();
    zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.offsetX, ev.offsetY);
  };
  app.canvas.addEventListener('wheel', onWheel, { passive: false });

  const cleanup = () => {
    unsubscribe();
    app.renderer.off('resize', onResize);
    terrain.texture.destroy(true);
    politics.texture.destroy(true);
    app.canvas.removeEventListener('wheel', onWheel);
  };
  return { cleanup, handles };
}

function drawHex(g: Graphics, h: Hex, lineColor: number, width: number, alpha = 1): void {
  g.clear();
  g.poly(hexPolyPoints(h, HEX_SIZE)).stroke({ color: lineColor, width, alpha });
}

/**
 * Pixi v8's ResizePlugin assigns its internal `_cancelResize` only after the first resize fires,
 * but `destroy()` calls it unconditionally — so tearing down an app that never resized throws a
 * benign `_cancelResize is not a function`. Swallow it so it never reaches the React tree.
 */
function safeDestroy(app: Application): void {
  try {
    app.destroy({ removeView: true }, { children: true });
  } catch {
    /* benign Pixi v8 teardown quirk */
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
