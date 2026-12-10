import { geoNaturalEarth1 } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Point } from '@civa/hex-core';
import countries50m from 'world-atlas/countries-50m.json';

// All layers, including tile picking and capital locations, share these board coordinates.
export const HEX_SIZE = 13;
export const COLUMNS = 176;
const unit = geoNaturalEarth1().scale(1).translate([0, 0]);
const north = unit([0, 85])![1];
const south = unit([0, -58])![1];
export const atlasWidth = Math.ceil(COLUMNS * Math.sqrt(3) * HEX_SIZE);
const scale = atlasWidth / (2 * unit([180, 0])![0]);
export const atlasHeight = Math.ceil((south - north) * scale);
export const projection = geoNaturalEarth1()
  .rotate([-10, 0])
  .scale(scale)
  .translate([atlasWidth / 2, -north * scale])
  .clipExtent([
    [0, 0],
    [atlasWidth, atlasHeight],
  ]);
export const project = (lon: number, lat: number): Point => {
  const [x, y] = projection([lon, lat])!;
  return { x, y };
};
export const coordinates = (p: Point) => projection.invert!([p.x, p.y])!;

const topology = countries50m as unknown as Parameters<typeof mesh>[0];
const countryShapes = topology.objects.countries as NonNullable<Parameters<typeof mesh>[1]>;
const collection = feature(topology, countryShapes);
if (collection.type !== 'FeatureCollection') throw new Error('Expected Natural Earth countries');
export const countries = collection.features;
export const land = feature(topology, topology.objects.land!);
export const boundaries = mesh(topology, countryShapes, (a, b) => a !== b);
// A few neutral territories lack ISO codes. Give each a distinct local ID.
export const ids = countries.map((c, i) => (c.id == null ? 1000 + i : Number(c.id)));
