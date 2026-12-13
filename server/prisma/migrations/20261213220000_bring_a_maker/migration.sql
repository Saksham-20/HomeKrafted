-- "Bring a maker" (2026-12-13): invite tracking and the Community maker badge. Additive, nullable.
ALTER TABLE "SellerApplication" ADD COLUMN "invitedByCode" TEXT;
ALTER TABLE "Seller" ADD COLUMN "invitedBySellerId" TEXT;
ALTER TABLE "Seller" ADD COLUMN "inviteRewardedAt" TIMESTAMP(3);
ALTER TABLE "VendorProfile" ADD COLUMN "communityMakerSince" TIMESTAMP(3);
CREATE INDEX "Seller_invitedBySellerId_idx" ON "Seller"("invitedBySellerId");
