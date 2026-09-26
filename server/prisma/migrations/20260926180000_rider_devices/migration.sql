-- R6a (docs/RIDER-APP.md §0 D7, §10 "R6") — push for riders.
--
-- One new table, nothing else, nothing backfilled: a rider who has never
-- opened the R6 build simply has no row, which correctly reads as "no push
-- registered — the 5-second offer poll is the whole channel", exactly as
-- today.
--
--   `RiderDevice` — one row per registered FCM token. `token` is UNIQUE on its
--   own, not per rider: one phone handed from one rider to another has to move
--   to the person now holding it, or the first rider keeps hearing the second
--   one's offers (`PUT /rider/me/device` upserts by token and reassigns it).
--   `platform` is TEXT rather than an enum on purpose — a closed set checked in
--   the DTO, so a second platform is a code change and not a migration.
--   ON DELETE CASCADE: a rider's devices go with the rider. The token is a
--   credential-shaped identifier and is never returned, exported or logged in
--   full; nothing in this migration changes that.
--
-- Generated with `prisma migrate diff` against a scratch database; it contains
-- only `RiderDevice` statements.

-- CreateTable
CREATE TABLE "RiderDevice" (
    "id" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "appVersion" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiderDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RiderDevice_token_key" ON "RiderDevice"("token");

-- CreateIndex
CREATE INDEX "RiderDevice_riderId_idx" ON "RiderDevice"("riderId");

-- AddForeignKey
ALTER TABLE "RiderDevice" ADD CONSTRAINT "RiderDevice_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "Rider"("id") ON DELETE CASCADE ON UPDATE CASCADE;
