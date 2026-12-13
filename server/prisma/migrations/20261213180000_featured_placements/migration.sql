-- Paid featured placements (2026-12-13). Additive: a nullable column and a new table.
ALTER TABLE "Product" ADD COLUMN "featuredUntil" TIMESTAMP(3);

CREATE TABLE "FeaturedPlacement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeaturedPlacement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FeaturedPlacement_createdAt_idx" ON "FeaturedPlacement"("createdAt");
CREATE INDEX "FeaturedPlacement_vendorId_idx" ON "FeaturedPlacement"("vendorId");

ALTER TABLE "FeaturedPlacement" ADD CONSTRAINT "FeaturedPlacement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
