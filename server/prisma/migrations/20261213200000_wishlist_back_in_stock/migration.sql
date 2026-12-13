-- Back-in-stock alerts for wishlisted listings (2026-12-13). Additive, defaulted, no backfill:
-- the first sweep marks items whose listing is out of stock.
ALTER TABLE "WishlistItem" ADD COLUMN "awaitingRestock" BOOLEAN NOT NULL DEFAULT false;
