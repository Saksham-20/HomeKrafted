/**
 * The operator-run data pass R7 (docs/RIDER-APP.md §3a) promises: give every
 * dispatch zone the res-7 H3 hexagons its circle covered, so a zone that has
 * only ever been "a centre and a radius" gets a cell set an admin can review
 * and touch up on `/admin/zones`.
 *
 * **Why this is a script, not part of the migration.** The migration
 * (`20260926120000_rider_zone_cells`) only creates the tables and columns and
 * backfills nothing (M36's rule: a guess written onto real data looks
 * authoritative). Turning a circle into cells is a *judgement* — a cell that two
 * circles both cover has to go to one of them — and the old code made that
 * judgement on every dispatch tick, invisibly, for ever. Here it is made
 * **once, and printed**, so somebody reads the contested cells before they exist.
 *
 * **What it does**
 *  - For each zone that holds NO cells yet, keep the res-7 cells whose centroid
 *    lies inside its circle (`cellsForCircle` — the same haversine the circles used).
 *  - A cell wanted by two circles goes to the nearer centre (the old `zoneFor`
 *    tie-break); identical distance goes to the name that sorts first; an open
 *    zone always beats a closed one. Every contested cell is printed with its
 *    position, both zones and the winner. (It never prints a cell id — that is
 *    plumbing; the position is what an operator can find on a map.)
 *  - Lists the kitchens that would be left outside every open zone (name and
 *    area only — never a pickup address). Those are the gaps to paint on the map.
 *
 * **Read-only unless you pass `--apply`.** `--apply` is additive and idempotent:
 * it never touches a zone that already has a cell and never takes a cell another
 * zone holds, so running it twice changes nothing the second time.
 *
 * **Point it at the right database.** It uses `DATABASE_URL` like every other
 * script here and prints which database that is before it does anything.
 *
 *   npx ts-node prisma/backfill-zone-cells.ts            # dry run — report only, writes nothing
 *   npx ts-node prisma/backfill-zone-cells.ts --apply    # writes the cells shown above
 *
 * Do this before `RIDER_ZONES_H3=true` (see `.env.example`): run it read-only,
 * read the contested cells, run it with `--apply`, tidy the map on `/admin/zones`,
 * and watch the dispatcher's "Zone shadow disagreement" log until it is quiet.
 */
import { PrismaClient } from '@prisma/client';
import { PUBLICLY_LISTED } from '../src/catalog/moderation';
import { zoneCellFor } from '../src/rider/h3';
import { planZoneCells } from '../src/rider/zone-backfill';

const prisma = new PrismaClient();

const APPLY = process.argv.includes('--apply');
const MAX_KITCHENS_PRINTED = 50;

/** `postgresql://user:pw@host:5432/name?x=y` -> `host:5432/name`, so the operator sees the target and no credential. */
function describeDatabase(url: string | undefined): string {
  if (!url) return '(DATABASE_URL is not set)';
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return '(DATABASE_URL could not be read)';
  }
}

async function main() {
  console.log(`Database: ${describeDatabase(process.env.DATABASE_URL)}`);
  console.log(APPLY ? 'Mode: --apply (writes)\n' : 'Mode: dry run (writes nothing; pass --apply to write)\n');

  const [zones, heldRows] = await Promise.all([
    prisma.deliveryZone.findMany({ include: { _count: { select: { cells: true } } }, orderBy: { name: 'asc' } }),
    prisma.deliveryZoneCell.findMany({ select: { cell: true, zone: { select: { isActive: true } } } }),
  ]);
  if (zones.length === 0) {
    console.log('No delivery zones exist — nothing to derive. (Seed them with prisma/seed-rider-zones.ts.)');
    return;
  }

  const plan = planZoneCells(
    zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      isActive: zone.isActive,
      centerLat: zone.centerLat,
      centerLng: zone.centerLng,
      radiusKm: zone.radiusKm,
      heldCellCount: zone._count.cells,
    })),
    new Set(heldRows.map((row) => row.cell)),
  );

  console.log('Cells per zone:');
  for (const zone of plan.zones) {
    if (zone.alreadyHasCells) {
      console.log(`  = ${zone.name}${zone.isActive ? '' : ' (closed)'}: already has cells — left untouched`);
    } else {
      const note = zone.leftWithCurrentHolder > 0 ? `, ${zone.leftWithCurrentHolder} more left with the zone that holds them` : '';
      console.log(`  + ${zone.name}${zone.isActive ? '' : ' (closed)'}: ${zone.cells.length} cells${note}`);
    }
  }

  console.log(`\nContested cells (${plan.contested.length}) — wanted by more than one circle, given to the first zone named:`);
  if (plan.contested.length === 0) {
    console.log('  none');
  }
  for (const cell of plan.contested) {
    console.log(`  (${cell.centre.lat.toFixed(4)}, ${cell.centre.lng.toFixed(4)})  ${cell.zoneNames.map((n) => `"${n}"`).join(' vs ')}  ->  "${cell.winner}"`);
  }

  // Kitchens the finished map would leave outside every OPEN zone. Only the
  // coarse `Vendor.location` label is read — a pickup address never leaves the DB.
  const held = new Map<string, boolean>(); // cell -> held by an open zone
  for (const row of heldRows) held.set(row.cell, row.zone.isActive);
  const openPlanned = new Set(plan.zones.filter((z) => z.isActive).flatMap((z) => z.cells));
  const kitchens = await prisma.vendor.findMany({
    where: { products: { some: { ...PUBLICLY_LISTED, isAvailable: true } } },
    select: { name: true, location: true, lat: true, lng: true },
    orderBy: { name: 'asc' },
  });
  const outside = kitchens.filter((kitchen) => {
    const cell = zoneCellFor({ lat: kitchen.lat, lng: kitchen.lng });
    return !cell || !(held.get(cell) === true || openPlanned.has(cell));
  });
  console.log(`\nKitchens left outside every open zone (${outside.length} of ${kitchens.length}) — jobs there would dispatch to everybody:`);
  if (outside.length === 0) console.log('  none');
  for (const kitchen of outside.slice(0, MAX_KITCHENS_PRINTED)) {
    console.log(`  ${kitchen.name} — ${kitchen.location}`);
  }
  if (outside.length > MAX_KITCHENS_PRINTED) console.log(`  … and ${outside.length - MAX_KITCHENS_PRINTED} more`);

  const toWrite = plan.zones.filter((z) => z.cells.length > 0);
  const total = toWrite.reduce((sum, z) => sum + z.cells.length, 0);
  if (!APPLY) {
    console.log(`\nDry run: ${total} cells across ${toWrite.length} zones would be written. Re-run with --apply to write them.`);
    return;
  }

  // One transaction, so a zone is never half painted. `skipDuplicates` is the
  // belt to the plan's braces: a cell someone painted by hand between the read
  // above and this write is left with them, never stolen.
  const written = await prisma.$transaction(async (tx) => {
    let count = 0;
    for (const zone of toWrite) {
      const result = await tx.deliveryZoneCell.createMany({
        data: zone.cells.map((cell) => ({ zoneId: zone.zoneId, cell })),
        skipDuplicates: true,
      });
      count += result.count;
    }
    return count;
  });
  console.log(`\nApplied: ${written} cells written across ${toWrite.length} zones.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
