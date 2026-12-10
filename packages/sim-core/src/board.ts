import { geoStream, type GeoStream } from 'd3-geo';
import {
  hexAdd,
  hexDistance,
  hexKey,
  hexToPixel,
  pixelToHex,
  HEX_DIRECTIONS,
  type Hex,
} from '@civa/hex-core';
import type { BiomeKind } from '@civa/shared-types';
import { coordinates, countries, ids, projection, HEX_SIZE, project } from './atlas.js';

export const nations = [
  {
    id: 'usa',
    iso: 840,
    name: 'США',
    capital: 'Вашингтон',
    lon: -77.04,
    lat: 38.9,
    color: 0x5088ba,
  },
  {
    id: 'china',
    iso: 156,
    name: 'Китай',
    capital: 'Пекин',
    lon: 116.4,
    lat: 39.9,
    color: 0xc36f53,
  },
  {
    id: 'russia',
    iso: 643,
    name: 'Россия',
    capital: 'Москва',
    lon: 37.62,
    lat: 55.75,
    color: 0x64a072,
  },
  {
    id: 'brazil',
    iso: 76,
    name: 'Бразилия',
    capital: 'Бразилиа',
    lon: -47.9,
    lat: -15.8,
    color: 0xaf71a2,
  },
  {
    id: 'germany',
    iso: 276,
    name: 'Германия',
    capital: 'Берлин',
    lon: 13.4,
    lat: 52.52,
    color: 0xc49b51,
  },
  {
    id: 'india',
    iso: 356,
    name: 'Индия',
    capital: 'Нью-Дели',
    lon: 77.21,
    lat: 28.61,
    color: 0x55a899,
  },
  {
    id: 'japan',
    iso: 392,
    name: 'Япония',
    capital: 'Токио',
    lon: 139.69,
    lat: 35.68,
    color: 0xcb7191,
  },
  {
    id: 'egypt',
    iso: 818,
    name: 'Египет',
    capital: 'Каир',
    lon: 31.24,
    lat: 30.04,
    color: 0xb98559,
  },
] as const;
export type NationId = (typeof nations)[number]['id'];
export const nationInfo = (id: NationId) => nations.find((n) => n.id === id)!;
export type Stock = { food: number; materials: number; fuel: number };
export interface LandCell {
  key: string;
  hex: Hex;
  iso: number;
  biome: BiomeKind;
  resource: keyof Stock | null;
  coastal: boolean;
}

const width = HEX_SIZE * Math.sqrt(3);
const height = HEX_SIZE * 1.5;
let cached: ReturnType<typeof makeBoard> | undefined;
export const board = () => (cached ??= makeBoard());
export function distance(a: string, b: string) {
  const cells = board().cells;
  return hexDistance(cells.get(a)!.hex, cells.get(b)!.hex);
}

// Intersect projected country rings with rows of hex centres. The server and browser use the
// identical cells, including holes and narrow islands, without a DOM or a network map service.
function makeBoard() {
  const cells = new Map<string, LandCell>();
  countries.forEach((country, index) => {
    const rows = new Map<number, number[]>();
    let ring: [number, number][] = [];
    const stream: GeoStream = {
      polygonStart() {
        rows.clear();
      },
      lineStart() {
        ring = [];
      },
      point(x, y) {
        ring.push([x, y]);
      },
      lineEnd() {
        for (let i = 0; i < ring.length; i++) {
          const [x, y] = ring[i]!;
          const [u, v] = ring[(i + 1) % ring.length]!;
          for (
            let row = Math.ceil(Math.min(y, v) / height);
            row < Math.ceil(Math.max(y, v) / height);
            row++
          ) {
            const xs = rows.get(row) ?? [];
            xs.push(x + ((row * height - y) * (u - x)) / (v - y));
            rows.set(row, xs);
          }
        }
      },
      polygonEnd() {
        for (const [r, xs] of rows) {
          xs.sort((a, b) => a - b);
          for (let i = 0; i + 1 < xs.length; i += 2) {
            for (
              let q = Math.ceil(xs[i]! / width - r / 2);
              q < Math.ceil(xs[i + 1]! / width - r / 2);
              q++
            ) {
              const hex = { q, r },
                key = hexKey(hex);
              const [, lat] = coordinates(hexToPixel(hex, HEX_SIZE));
              const hash = Math.abs(Math.imul(q, 374761393) ^ Math.imul(r, 668265263)) % 100;
              const a = Math.abs(lat);
              const biome: BiomeKind =
                hash < 13
                  ? 'mountains'
                  : a >= 60
                    ? 'tundra'
                    : a >= 45
                      ? 'taiga'
                      : a >= 18 && a <= 33
                        ? 'desert'
                        : 'plains';
              const resource =
                hash % 7 === 0
                  ? biome === 'desert'
                    ? 'fuel'
                    : biome === 'plains'
                      ? 'food'
                      : 'materials'
                  : null;
              cells.set(key, { key, hex, iso: ids[index]!, biome, resource, coastal: false });
            }
          }
        }
      },
      sphere() {},
    };
    geoStream(country, projection.stream(stream));
  });
  const capitals = {} as Record<NationId, string>;
  for (const n of nations) {
    const target = pixelToHex(project(n.lon, n.lat), HEX_SIZE);
    const home = [...cells.values()]
      .filter((c) => c.iso === n.iso)
      .sort((a, b) => hexDistance(a.hex, target) - hexDistance(b.hex, target));
    const capital = home[0]!;
    capitals[n.id] = capital.key;
    // Every starting economy has the same chance to develop a domestic field.
    const nearby = home.filter(
      (c) => c.key !== capital.key && hexDistance(c.hex, capital.hex) <= 4,
    );
    if (nearby[0]) nearby[0].resource = 'fuel';
  }
  for (const c of cells.values())
    c.coastal = HEX_DIRECTIONS.some((d) => !cells.has(hexKey(hexAdd(c.hex, d))));
  return { cells, capitals };
}
