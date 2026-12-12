-- G4 personalisation, gift wrap fee snapshot, shop breaks, shopper account deletion (2026-12-13).
-- All additive and nullable: no backfill, and the previous API keeps working.
ALTER TABLE "CartItem" ADD COLUMN "personalisation" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "personalisation" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "giftWrapFee" DECIMAL(10,2);
ALTER TABLE "OrderItem" ADD COLUMN "personalisationFee" DECIMAL(10,2);
ALTER TABLE "Vendor" ADD COLUMN "onBreakUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);
