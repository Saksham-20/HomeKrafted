import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** An admin's open-ended feature stays open-ended; otherwise the later of the two ends wins. */
export function nextFeaturedUntil(featured: boolean, current: Date | null, endsAt: Date): Date | null {
  if (featured && current === null) return null;
  if (featured && current && current > endsAt) return current;
  return endsAt;
}

export interface PlacementInput {
  productId: string;
  vendorId: string;
  days: number;
  /** Rupees received; 0 for a free placement (a trial, or a "Bring a maker" reward). */
  amount: number;
  reference?: string | null;
  note?: string | null;
  /** An admin's user id, or `system` for an automatic grant. */
  createdById: string;
}

/**
 * Feature one listing for `days` from `now` and keep the record (2026-12-13).
 * Shared by the admin's paid placements and "Bring a maker" rewards, so both
 * obey the same rule: the listing joins the featured set unranked, and an
 * open-ended feature is never given an end. `FeaturedPlacementsService`
 * takes it off the front when the period ends.
 */
export async function recordFeaturedPlacement(prisma: PrismaService, input: PlacementInput, now: Date) {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: input.productId },
    select: { featured: true, featuredUntil: true },
  });
  const endsAt = new Date(now.getTime() + input.days * DAY_MS);
  const featuredUntil = nextFeaturedUntil(product.featured, product.featuredUntil, endsAt);
  return prisma.$transaction(async (tx) => {
    const created = await tx.featuredPlacement.create({
      data: {
        productId: input.productId,
        vendorId: input.vendorId,
        startsAt: now,
        endsAt,
        amount: input.amount,
        reference: input.reference?.trim() || null,
        note: input.note?.trim() || null,
        createdById: input.createdById,
      },
    });
    await tx.product.update({
      where: { id: input.productId },
      data: { featured: true, featuredUntil },
      select: { id: true },
    });
    return created;
  });
}
