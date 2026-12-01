-- 2026-11-29: occasion delivery slots (date + time slot + express on a
-- scheduled-delivery shelf), the interest/waitlist table, and three
-- Become a Home Entrepreneur specialties. All additive: no existing row changes.

-- CreateEnum
CREATE TYPE "InterestTopic" AS ENUM ('app', 'salt_magic', 'home_services', 'franchise');

-- AlterEnum (PostgreSQL 12+ allows several ADD VALUEs in one transaction;
-- production runs Postgres 16)
ALTER TYPE "SellerSpecialty" ADD VALUE 'florist';
ALTER TYPE "SellerSpecialty" ADD VALUE 'event_decor';
ALTER TYPE "SellerSpecialty" ADD VALUE 'home_services';

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "scheduledDelivery" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "expressDelivery" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OrderShipment" ADD COLUMN     "deliverySlot" TEXT;

-- CreateTable
CREATE TABLE "InterestSignup" (
    "id" TEXT NOT NULL,
    "topic" "InterestTopic" NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "city" TEXT,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterestSignup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InterestSignup_topic_createdAt_idx" ON "InterestSignup"("topic", "createdAt");
