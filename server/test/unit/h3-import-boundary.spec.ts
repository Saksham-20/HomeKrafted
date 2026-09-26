import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { stripComments } from './strip-comments';

/**
 * R7 (docs/RIDER-APP.md §3a) — `h3-js` has exactly one import site, and the two
 * documented ways to get it wrong are not in the tree.
 *
 * - **One import site** (`src/rider/h3.ts`): the library is 464 KB, is server-only, and
 *   every call into it is a place a wrong assumption (a number for an id, a range it does
 *   not check) can hide. Dispatch, the admin editor, the backfill, the pentagon script
 *   and the specs all go through the wrapper.
 * - **No `gridRingUnsafe`**: documented to return silently wrong results when a ring
 *   encircles a pentagon without touching it (uber/h3 #1241), and a silent wrong answer
 *   in dispatch is a rider who never gets offers.
 *
 * Comments are stripped first (this repo quotes both names in prose constantly, and a
 * scan that counts a comment as code fails open in the other direction).
 */

const SERVER = join(__dirname, '..', '..');
const SCANNED_DIRS = ['src', 'prisma', 'scripts', 'test'];
const THIS_FILE = 'test/unit/h3-import-boundary.spec.ts';
const THE_WRAPPER = 'src/rider/h3.ts';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist' || name === 'migrations') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|mjs|cjs|js)$/.test(name) ? [path] : [];
  });
}

const files = SCANNED_DIRS.flatMap((dir) => sourceFiles(join(SERVER, dir)))
  .map((path) => ({ path, rel: relative(SERVER, path), code: stripComments(readFileSync(path, 'utf8')) }))
  .filter((f) => f.rel !== THIS_FILE);

describe('h3-js is imported in exactly one file', () => {
  it('scans a real tree (the layout has not moved under this spec)', () => {
    expect(files.length).toBeGreaterThan(200);
    expect(files.some((f) => f.rel === THE_WRAPPER)).toBe(true);
  });

  it('src/rider/h3.ts is the only file that imports or requires it', () => {
    const importers = files
      .filter((f) => /(?:from\s+|require\(\s*|import\(\s*|import\s+)['"]h3-js['"]/.test(f.code))
      .map((f) => f.rel);
    expect(importers).toEqual([THE_WRAPPER]);
  });

  it('is a runtime dependency of the server, not a devDependency — the API needs it at runtime', () => {
    const pkg = JSON.parse(readFileSync(join(SERVER, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.['h3-js']).toBeDefined();
    expect(pkg.devDependencies?.['h3-js']).toBeUndefined();
  });
});

describe('the H3 hazards documented in the plan are not in the tree', () => {
  it('nothing calls gridRingUnsafe (gridDisk is the only traversal, wrapped as neighbourCells)', () => {
    const offenders = files.filter((f) => /gridRingUnsafe/.test(f.code)).map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it('nothing parses a cell id as a number (an H3 index is 64 bits and a JS number holds 53)', () => {
    const offenders = files
      .filter((f) => f.rel.startsWith('src/rider') || f.rel.startsWith('src/admin/riders'))
      .filter((f) => /(?:Number|parseInt|parseFloat)\(\s*[^)]*\b(?:cell|lastCell|pickupCell|dropCell)\b/i.test(f.code))
      .map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it('the wrapper itself imports nothing from Prisma and reads no clock', () => {
    const wrapper = files.find((f) => f.rel === THE_WRAPPER)?.code ?? '';
    expect(wrapper).not.toMatch(/@prisma\/client|PrismaService/);
    expect(wrapper).not.toMatch(/new Date\(|Date\.now\(/);
  });
});
