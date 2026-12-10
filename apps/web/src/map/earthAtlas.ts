import { geoGraticule, geoPath } from 'd3-geo';
import {
  atlasWidth,
  atlasHeight,
  projection,
  land,
  boundaries,
  countries,
  ids,
} from '@civa/sim-core/atlas';
export {
  atlasWidth,
  atlasHeight,
  COLUMNS,
  coordinates,
  HEX_SIZE,
  project,
} from '@civa/sim-core/atlas';

function sheet(width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.ceil((atlasHeight * width) / atlasWidth);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(width / atlasWidth, width / atlasWidth);
  return { ctx, path: geoPath(projection, ctx) };
}

export const SEA_COLOR = 0x143746;

/** Continuous coastlines for the overview. At tactical scale Pixi adds the playable hexes. */
export function paintAtlas(ownerColor: (id: number) => number | undefined) {
  const { ctx, path } = sheet(3000);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  path(geoGraticule().step([20, 20])());
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#29505d';
  ctx.stroke();

  ctx.beginPath();
  path(land);
  ctx.strokeStyle = '#204855';
  ctx.lineWidth = 17;
  ctx.stroke();
  ctx.strokeStyle = '#48707a';
  ctx.lineWidth = 6;
  ctx.stroke();
  const terrain = ctx.createLinearGradient(0, 0, 0, atlasHeight);
  for (const [stop, ink] of [
    [0, '#e2e2cf'],
    [0.2, '#c6cfb2'],
    [0.42, '#ded0a5'],
    [0.59, '#b7c6a4'],
    [0.83, '#d6c499'],
    [1, '#c0c6b3'],
  ] as const)
    terrain.addColorStop(stop, ink);
  ctx.fillStyle = terrain;
  ctx.fill();

  const politics = sheet(3000);
  for (const [i, country] of countries.entries()) {
    const color = ownerColor(ids[i]!);
    if (color === undefined) continue;
    politics.ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
    politics.ctx.globalAlpha = 0.65;
    politics.ctx.beginPath();
    politics.path(country);
    politics.ctx.fill();
  }
  politics.ctx.globalAlpha = 1;
  politics.ctx.beginPath();
  politics.path(boundaries);
  politics.ctx.lineWidth = 2.2;
  politics.ctx.strokeStyle = '#657467';
  politics.ctx.stroke();
  return { terrain: ctx.canvas, political: politics.ctx.canvas };
}
