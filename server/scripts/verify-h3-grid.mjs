#!/usr/bin/env node
/**
 * The pentagon check for R7's H3 zones (docs/RIDER-APP.md §3a) — a script, not a
 * test, because it verifies a property of the *map of our city*, not of our code.
 *
 * H3 tiles the globe with hexagons, except for exactly 12 pentagons per
 * resolution (the icosahedron's vertices). Two things go wrong near one:
 *   - a k-ring around a cell that reaches a pentagon has FEWER than 1 + 3k(k+1)
 *     cells, and
 *   - `gridRingUnsafe` returns silently wrong results (uber/h3 #1241).
 * The plan says H3 orients its icosahedron to put those pentagons in the ocean,
 * and says to prove it for our grid rather than trust the sentence. This does:
 *
 *   node scripts/verify-h3-grid.mjs
 *
 * What it checks, through `src/rider/h3.ts` (the one file that imports `h3-js`,
 * so this script exercises the wrapper dispatch actually uses):
 *   1. Every res-7 cell of the tricity grid box (the landmarks, padded — the same
 *      box `GET /admin/riders/zones/grid` offers): none is a pentagon, and the
 *      disk of radius 1 and 2 around it has exactly 1 + 3k(k+1) cells (7 and 19).
 *      A pentagon within two rings would break the count.
 *   2. The same at res 9 around every seeded zone's centre (the demand bucket),
 *      out to two rings.
 *   3. A CONTROL: the disk of radius 2 around a real pentagon has 16 cells, not
 *      19 — proof the count in (1) would have caught one.
 *   4. How far the nearest of the 12 res-7 pentagons is from the tricity, so the
 *      verdict is a distance and not only a pass.
 *
 * Exit code 0 and a `VERDICT: PASS` line, or exit code 1 and `VERDICT: FAIL`.
 * The result belongs in the changelog. Needs `ts-node` (a devDependency), and
 * touches no database and no network.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = resolve(here, '..');
const require = createRequire(import.meta.url);

// The wrapper and the geo table are TypeScript; transpile them on the fly.
process.env.TS_NODE_PROJECT = resolve(serverRoot, 'tsconfig.json');
require('ts-node').register({ transpileOnly: true, project: resolve(serverRoot, 'tsconfig.json') });

const h3 = require(resolve(serverRoot, 'src/rider/h3.ts'));
const geo = require(resolve(serverRoot, 'src/common/geo.ts'));
const { tricityGridBox } = require(resolve(serverRoot, 'src/admin/riders/zone-grid.ts'));

/** 1 + 3k(k+1): the size of a full hexagonal disk of radius k. */
const fullDisk = (k) => 1 + 3 * k * (k + 1);

const problems = [];
const fail = (message) => problems.push(message);

// --- 1. res 7, every cell of the tricity grid box -------------------------
const cells7 = h3.cellsCoveringBox(tricityGridBox());
if (cells7.length === 0) fail('the tricity box produced no res-7 cells at all');
for (const cell of cells7) {
  if (h3.isPentagonCell(cell)) fail(`res-7 cell ${cell} is a pentagon`);
  for (const k of [1, 2]) {
    const size = h3.neighbourCells(cell, k).length + 1; // neighbourCells excludes the cell itself
    if (size !== fullDisk(k)) fail(`res-7 cell ${cell}: disk of radius ${k} has ${size} cells, expected ${fullDisk(k)}`);
  }
  for (const neighbour of h3.neighbourCells(cell, 2)) {
    if (h3.isPentagonCell(neighbour)) fail(`res-7 cell ${cell} has a pentagon within two rings`);
  }
}

// --- 2. res 9 around every seeded zone centre -----------------------------
// The launch zones are named by the curated area their centre comes from; read
// the ids out of the seed rather than keeping a second list that can drift.
const seedSource = readFileSync(resolve(serverRoot, 'prisma/seed-rider-zones.ts'), 'utf8');
const areaIds = [...seedSource.matchAll(/areaId:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
if (areaIds.length === 0) fail('found no zone centres in prisma/seed-rider-zones.ts');
const centres = areaIds.map((id) => {
  const area = geo.areaById(id);
  if (!area) fail(`seed-rider-zones.ts names an area (${id}) that TRICITY_AREAS does not have`);
  return area;
}).filter(Boolean);

let cells9Checked = 0;
for (const centre of centres) {
  const origin = h3.demandCellFor(centre);
  if (!origin) {
    fail(`could not place ${centre.label} at res 9`);
    continue;
  }
  const disk = [origin, ...h3.neighbourCells(origin, 2)];
  for (const cell of disk) {
    cells9Checked += 1;
    if (h3.isPentagonCell(cell)) fail(`res-9 cell ${cell} near ${centre.label} is a pentagon`);
  }
  for (const k of [1, 2]) {
    const size = h3.neighbourCells(origin, k).length + 1;
    if (size !== fullDisk(k)) fail(`res-9 cell at ${centre.label}: disk of radius ${k} has ${size} cells, expected ${fullDisk(k)}`);
  }
}

// --- 3. the control: a real pentagon must fail the count ------------------
const pentagons7 = h3.pentagonCells(7);
if (pentagons7.length !== 12) fail(`expected 12 pentagons at res 7, the library reports ${pentagons7.length}`);
const controlPentagon = pentagons7[0];
const controlSize = h3.neighbourCells(controlPentagon, 2).length + 1;
if (controlSize === fullDisk(2)) {
  fail('CONTROL FAILED: a disk of radius 2 around a pentagon still has 19 cells, so the count above cannot see a pentagon');
}

// --- 4. how far away the nearest pentagon is ------------------------------
let nearestKm = Infinity;
for (const pentagon of pentagons7) {
  const c = h3.cellCentre(pentagon);
  for (const centre of centres) nearestKm = Math.min(nearestKm, geo.distanceKm(c, centre));
}

const summary = `${cells7.length} res-7 cells (tricity box), ${cells9Checked} res-9 cells around ${centres.length} zone centres; control pentagon disk radius 2 = ${controlSize} cells (a full disk is ${fullDisk(2)}); nearest of the 12 res-7 pentagons is ${Math.round(nearestKm)} km from the nearest zone centre`;

if (problems.length > 0) {
  for (const problem of problems.slice(0, 20)) console.error(`  x ${problem}`);
  if (problems.length > 20) console.error(`  … and ${problems.length - 20} more`);
  console.log(`VERDICT: FAIL — ${problems.length} problem(s); ${summary}`);
  process.exit(1);
}
console.log(`VERDICT: PASS — no pentagon within two rings of any checked cell; ${summary}`);
