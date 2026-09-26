import { Prisma } from '@prisma/client';
import { HeldCell } from './zones';

/**
 * Every held cell, keyed by cell id — what `zoneForCell` resolves against.
 * One query, however many jobs or riders are being decided: dispatch loads it
 * once per tick, not once per job (a tick can hold a dozen jobs and the whole
 * map is a few hundred rows).
 *
 * **Includes a closed zone's cells**, flagged `isActive: false`, because the
 * consumers need both facts: `zoneForCell` must not match them, and the admin
 * grid/coverage must still know who is holding them. Takes anything shaped like
 * a Prisma client or transaction, so a caller inside `$transaction` reads under
 * its own snapshot.
 */
export async function loadHeldCells(
  db: Pick<Prisma.TransactionClient, 'deliveryZoneCell'>,
): Promise<Map<string, HeldCell>> {
  const rows = await db.deliveryZoneCell.findMany({
    select: { cell: true, zone: { select: { id: true, isActive: true } } },
  });
  return new Map(rows.map((row) => [row.cell, { zoneId: row.zone.id, isActive: row.zone.isActive }]));
}
