import type { PrismaClient } from '@prisma/client';

/**
 * Sets `Rider.deliveredCount` to the number of jobs the rider has actually
 * delivered, **counted from the rows** — never `increment`.
 *
 * The column existed, and was read by `GET /rider/me` (the app's Home screen
 * shows "All-time deliveries"), the admin rider list and the data export,
 * but nothing anywhere wrote it, so every rider read 0 for ever — found by
 * `rider/`'s `npm run contract`, which delivers a job and reads the count
 * back. A column with a reader and no writer is the same bug as the reverse.
 *
 * Recomputed rather than incremented for the reason `ReviewAggregatesService`
 * gives: a denormalised aggregate that is bumped drifts the first time a path
 * forgets, or runs twice, and nothing can then say what the right number was.
 * Every path that moves a job to `delivered` calls this once
 * (`RiderJobsService.deliver`, `AdminDeliveriesService.overrideDeliver`);
 * running it again is harmless.
 */
export async function recomputeDeliveredCount(
  prisma: Pick<PrismaClient, 'deliveryJob' | 'rider'>,
  riderId: string,
): Promise<number> {
  const delivered = await prisma.deliveryJob.count({ where: { riderId, status: 'delivered' } });
  await prisma.rider.update({ where: { id: riderId }, data: { deliveredCount: delivered } });
  return delivered;
}
