-- R7 (docs/RIDER-APP.md §3a, §10) — zones become sets of H3 hexagons.
--
-- Additive only: one new table, four new nullable columns, three indexes.
-- Nothing is backfilled and nothing is dropped, so the API can be restarted
-- on either side of this migration and a row from before it reads as "no cell
-- computed" (every reader falls back to the stored coordinates).
--
--   1. `DeliveryZoneCell` — one res-7 H3 hexagon held by one zone. `cell` is
--      UNIQUE on its own, not per zone: uniqueness is the feature, it is what
--      removes the circles' overlap tie-break, and it is why a second zone
--      claiming a held cell is a 409 naming the zone that has it. CHAR(15)
--      because an H3 index is 64 bits and always prints as 15 hex digits, and
--      it is a string end to end — never a number.
--      A zone starts with NO cells: `prisma/backfill-zone-cells.ts` (operator-
--      run, read-only unless `--apply`) derives them from each circle, and
--      dispatch keeps using the circles until `RIDER_ZONES_H3` is switched on.
--   2. `Rider.lastCell` — the res-7 cell of the last fix, written with it.
--   3. `DeliveryJob.pickupCell` / `.dropCell` — res-7, snapshotted at job
--      creation; indexed on the pickup, which is what "which zone holds this
--      job" and the coverage count read.
--   4. `RiderLocationPing.cell` — res-9, the demand bucket; indexed so a
--      `GROUP BY cell` heatmap is not a table scan.
--
-- No Postgres extension: `h3-pg` is not installed on the box and must not
-- become a deploy prerequisite — every cell is computed in the API.
--
-- Generated with `prisma migrate diff` against a scratch database; the working
-- tree's other uncommitted migration (`20260919180000_order_abandoned_at`) is not
-- part of it.

-- AlterTable
ALTER TABLE "DeliveryJob" ADD COLUMN     "dropCell" CHAR(15),
ADD COLUMN     "pickupCell" CHAR(15);

-- AlterTable
ALTER TABLE "Rider" ADD COLUMN     "lastCell" CHAR(15);

-- AlterTable
ALTER TABLE "RiderLocationPing" ADD COLUMN     "cell" CHAR(15);

-- CreateTable
CREATE TABLE "DeliveryZoneCell" (
    "id" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "cell" CHAR(15) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryZoneCell_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryZoneCell_cell_key" ON "DeliveryZoneCell"("cell");

-- CreateIndex
CREATE INDEX "DeliveryZoneCell_zoneId_idx" ON "DeliveryZoneCell"("zoneId");

-- CreateIndex
CREATE INDEX "DeliveryJob_pickupCell_idx" ON "DeliveryJob"("pickupCell");

-- CreateIndex
CREATE INDEX "RiderLocationPing_cell_idx" ON "RiderLocationPing"("cell");

-- AddForeignKey
ALTER TABLE "DeliveryZoneCell" ADD CONSTRAINT "DeliveryZoneCell_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "DeliveryZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

