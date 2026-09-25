-- R4 (docs/RIDER-APP.md §10) — rider safety, support and compliance.
--
-- Three additive changes, no backfill and nothing dropped:
--
--   1. `RiderSosEvent.lat` / `.lng` become nullable. A rider in trouble is
--      never made to wait for a GPS fix, and an SOS with no position is
--      stored as no position (never 0,0). Every existing row keeps the
--      coordinates it has; loosening NOT NULL cannot fail on live data.
--   2. `RiderSosEvent.acknowledgedById` / `.acknowledgedAt` — the admin who
--      saw an SOS is not always the one who closes it, so "acknowledged"
--      records who and when, beside the existing `resolvedById` /
--      `resolvedAt`. Both nullable; the FK is ON DELETE SET NULL like the
--      resolver's, because deleting an admin must not delete a safety
--      record.
--   3. `SupportTicket.category` — a nullable TEXT the rider app fills from
--      a closed list (checked at the DTO, not by an enum, so adding a
--      category is a code change rather than a migration). NULL on every
--      ticket raised before this and on every non-rider ticket.
--
-- The rider-level compliance columns this milestone reads
-- (`deletionRequestedAt`, `govRegisteredAt`, `exitedAt`) already exist —
-- R1 landed them so this would not need to touch `Rider`.

-- AlterTable
ALTER TABLE "RiderSosEvent" ADD COLUMN     "acknowledgedAt" TIMESTAMP(3),
ADD COLUMN     "acknowledgedById" TEXT,
ALTER COLUMN "lat" DROP NOT NULL,
ALTER COLUMN "lng" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SupportTicket" ADD COLUMN     "category" TEXT;

-- AddForeignKey
ALTER TABLE "RiderSosEvent" ADD CONSTRAINT "RiderSosEvent_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
