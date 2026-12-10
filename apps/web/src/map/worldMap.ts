import { board } from '@civa/sim-core/campaign';
import {
  hex,
  hexAdd,
  hexesInRange,
  hexKey,
  HEX_DIRECTIONS,
  hexToPixel,
  pixelToHex,
  type Hex,
  type Point,
} from '@civa/hex-core';
import type { BiomeKind, ResourceKind } from '@civa/shared-types';

import { atlasHeight, atlasWidth, COLUMNS, coordinates, HEX_SIZE, project } from './earthAtlas.js';

export { HEX_SIZE } from './earthAtlas.js';

/** Playable nations keyed by ISO 3166-1 numeric code, with capital coordinates [lon, lat]. */
interface NationDef {
  owner: number;
  name: string;
  capital: { name: string; lon: number; lat: number };
}
export const NATIONS: Record<number, NationDef> = {
  840: { owner: 0, name: 'United States', capital: { name: 'Washington', lon: -77.04, lat: 38.9 } },
  156: { owner: 1, name: 'China', capital: { name: 'Beijing', lon: 116.4, lat: 39.9 } },
  643: { owner: 2, name: 'Russia', capital: { name: 'Moscow', lon: 37.62, lat: 55.75 } },
  76: { owner: 3, name: 'Brazil', capital: { name: 'Brasília', lon: -47.9, lat: -15.8 } },
  276: { owner: 4, name: 'Germany', capital: { name: 'Berlin', lon: 13.4, lat: 52.52 } },
  356: { owner: 5, name: 'India', capital: { name: 'New Delhi', lon: 77.21, lat: 28.61 } },
};

export const OWNER_COLORS = [0x3d7fc4, 0xc44d3d, 0x49a05a, 0xb05aa0, 0xc9a23d, 0x3db0a0];

/** Mock military-base sites (lon/lat). Replaced by server-placed bases in later phases. */
const BASE_SITES: { owner: number; name: string; lon: number; lat: number }[] = [
  { owner: 0, name: 'Norfolk Base', lon: -76.3, lat: 36.8 },
  { owner: 0, name: 'Pearl Base', lon: -157.9, lat: 21.3 },
  { owner: 1, name: 'Qingdao Base', lon: 120.4, lat: 36.1 },
  { owner: 2, name: 'Murmansk Base', lon: 33.1, lat: 68.9 },
  { owner: 3, name: 'Manaus Base', lon: -60.0, lat: -3.1 },
  { owner: 4, name: 'Kiel Base', lon: 10.1, lat: 54.3 },
  { owner: 5, name: 'Mumbai Base', lon: 72.9, lat: 19.1 },
];

export interface WorldHex {
  hex: Hex;
  pixel: Point;
  lon: number;
  lat: number;
  land: boolean;
  biome: BiomeKind;
  countryId: number | null;
  owner: number; // -1 = neutral/unowned land
  /** A visible resource deposit on this tile, if any (drives the resource-icon layer). */
  resource: ResourceKind | null;
  /** True if the tile borders the ocean (enables building a Port). */
  coastal: boolean;
}

export interface WorldCity {
  hex: Hex;
  pixel: Point;
  name: string;
  owner: number;
  mine: boolean;
}

export interface WorldBase {
  hex: Hex;
  pixel: Point;
  name: string;
  owner: number;
  mine: boolean;
}

export interface World {
  hexes: WorldHex[];
  byKey: Map<string, WorldHex>;
  cities: WorldCity[];
  cityByKey: Map<string, WorldCity>;
  bases: WorldBase[];
  baseByKey: Map<string, WorldBase>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const ownerFor = (countryId: number | null): number =>
  countryId !== null ? (NATIONS[countryId]?.owner ?? -1) : -1;

let cached: World | null = null;

export const buildWorld = (): World => {
  if (cached) return cached;
  const t0 = performance.now();

  const landCells = board().cells;
  const hexes: WorldHex[] = [];
  const rowHeight = HEX_SIZE * 1.5;
  for (let row = 0; row <= Math.ceil(atlasHeight / rowHeight); row++) {
    for (let col = 0; col <= COLUMNS; col++) {
      const h = hex(col - Math.floor(row / 2), row);
      const pixel = hexToPixel(h, HEX_SIZE);
      const [lon, lat] = coordinates(pixel);
      const cell = landCells.get(hexKey(h));
      const countryId = cell?.iso ?? null;
      const land = countryId !== null;
      const biome = cell?.biome ?? 'ocean';
      hexes.push({
        hex: h,
        pixel,
        lon,
        lat,
        land,
        biome,
        countryId,
        owner: ownerFor(countryId),
        resource: cell?.resource ?? null,
        coastal: false,
      });
    }
  }

  const byKey = new Map(hexes.map((wh) => [hexKey(wh.hex), wh]));
  const occupied = new Set<string>();
  const placeMarker = (lon: number, lat: number, countryId: number): Hex => {
    const site = project(lon, lat);
    const target = pixelToHex(site, HEX_SIZE);
    // Sort by actual distance to the site. Nearby capitals and ports must stay independently clickable.
    const nearby = hexesInRange(target, 3)
      .map((h) => byKey.get(hexKey(h)))
      .filter((wh): wh is WorldHex => !!wh && !occupied.has(hexKey(wh.hex)))
      .sort(
        (a, b) =>
          Math.hypot(a.pixel.x - site.x, a.pixel.y - site.y) -
          Math.hypot(b.pixel.x - site.x, b.pixel.y - site.y),
      );
    const tile = nearby.find((wh) => wh.countryId === countryId) ?? nearby.find((wh) => !wh.land);
    if (!tile) throw new Error(`No tile for site ${lon}, ${lat}`);
    // Small islands such as Oahu still need one playable cell at tactical scale.
    if (!tile.land) {
      tile.land = true;
      tile.countryId = countryId;
      tile.owner = ownerFor(countryId);
      tile.biome = 'plains';
    }
    occupied.add(hexKey(tile.hex));
    return tile.hex;
  };

  const cities: WorldCity[] = Object.entries(NATIONS).map(([id, n]) => {
    const h = placeMarker(n.capital.lon, n.capital.lat, Number(id));
    return {
      hex: h,
      pixel: hexToPixel(h, HEX_SIZE),
      name: n.capital.name,
      owner: n.owner,
      mine: n.owner === 0,
    };
  });

  const idByOwner = new Map(Object.entries(NATIONS).map(([id, n]) => [n.owner, Number(id)]));
  const bases: WorldBase[] = BASE_SITES.map((b) => {
    const h = placeMarker(b.lon, b.lat, idByOwner.get(b.owner)!);
    return {
      hex: h,
      pixel: hexToPixel(h, HEX_SIZE),
      name: b.name,
      owner: b.owner,
      mine: b.owner === 0,
    };
  });

  for (const tile of hexes) {
    tile.coastal =
      tile.land && HEX_DIRECTIONS.some((d) => !byKey.get(hexKey(hexAdd(tile.hex, d)))?.land);
  }

  cached = {
    hexes,
    byKey,
    cities,
    cityByKey: new Map(cities.map((c) => [hexKey(c.hex), c])),
    bases,
    baseByKey: new Map(bases.map((b) => [hexKey(b.hex), b])),
    bounds: { minX: 0, minY: 0, maxX: atlasWidth, maxY: atlasHeight },
  };
  console.info(`[worldMap] built ${hexes.length} hexes in ${Math.round(performance.now() - t0)}ms`);
  return cached;
};
