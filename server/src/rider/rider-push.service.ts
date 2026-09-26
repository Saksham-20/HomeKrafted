import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FcmClient, isDeadRegistration } from './fcm.client';
import { buildAssignedPush, buildCancelledPush, buildOfferPush, PushPayload } from './rider-push';

/**
 * The three rider pushes (R6a) — an offer, an assignment, a cancellation — sent
 * to every device a rider has registered. Each method loads the few ids and times
 * the pure builders in `rider-push.ts` read, builds the message, sends it to each
 * device and cleans up after a dead one.
 *
 * **Fire-and-forget after the commit, and it swallows everything.** Callers write
 * `void this.riderPush.notifyOffer(...)`: a push must never slow or fail the
 * dispatch tick, the admin's assignment or the admin's cancellation. So every
 * method here resolves with nothing whatever happens — an unreachable database, a
 * transport that throws, a rider with no devices. (The 5-second offer poll is the
 * fallback for a push that never arrives, D7.)
 *
 * **Reads only what the message needs.** The job is read for its number and its
 * rider, nothing more — no address, no kitchen, no buyer — so nothing in this
 * file could put one on a lock screen even by mistake
 * (`rider-push.spec.ts` scans the queries as well as the builders).
 *
 * **A stale push is not sent.** An offer already answered or already past its
 * `expiresAt` is skipped, and an assignment or cancellation for a job the named
 * rider no longer holds is skipped: an admin who reassigns twice in a minute should
 * not leave the first rider with a notification about work that is gone.
 *
 * **A dead registration is deleted, and only on an answer that names the token**
 * (`isDeadRegistration`). Anything else — a 5xx, a rate limit, our own auth — leaves
 * the row alone; the next push tries again.
 */
@Injectable()
export class RiderPushService {
  private readonly logger = new Logger(RiderPushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fcm: FcmClient,
  ) {}

  /** `now` is a parameter so a test can pin the ttl; production passes nothing. */
  async notifyOffer(offerId: string, now: Date = new Date()): Promise<void> {
    try {
      const offer = await this.prisma.deliveryOffer.findUnique({
        where: { id: offerId },
        select: { id: true, riderId: true, status: true, expiresAt: true },
      });
      // Answered in the moment since it was written, or already past its own deadline:
      // a ring now would arrive for something the rider can no longer accept.
      if (!offer || offer.status !== 'offered' || offer.expiresAt.getTime() <= now.getTime()) return;

      await this.deliver(offer.riderId, buildOfferPush({ offerId: offer.id, expiresAt: offer.expiresAt, now }));
    } catch (err) {
      this.logger.warn(`Could not push offer ${offerId}: ${(err as Error).message}`);
    }
  }

  async notifyAssigned(jobId: string, riderId: string): Promise<void> {
    await this.notifyAboutJob(jobId, riderId, buildAssignedPush, 'assignment');
  }

  async notifyCancelled(jobId: string, riderId: string): Promise<void> {
    await this.notifyAboutJob(jobId, riderId, buildCancelledPush, 'cancellation');
  }

  private async notifyAboutJob(
    jobId: string,
    riderId: string,
    build: (job: { jobId: string; jobNumber: string }) => PushPayload,
    what: string,
  ): Promise<void> {
    try {
      const job = await this.prisma.deliveryJob.findUnique({ where: { id: jobId }, select: { id: true, jobNumber: true, riderId: true } });
      if (!job || job.riderId !== riderId) return;

      await this.deliver(riderId, build({ jobId: job.id, jobNumber: job.jobNumber }));
    } catch (err) {
      this.logger.warn(`Could not push the ${what} of job ${jobId}: ${(err as Error).message}`);
    }
  }

  private async deliver(riderId: string, payload: PushPayload): Promise<void> {
    const devices = await this.prisma.riderDevice.findMany({ where: { riderId }, select: { id: true, token: true } });

    // At most five devices; sent side by side, each with its own guard, so one that throws cannot stop the rest.
    await Promise.all(
      devices.map(async (device) => {
        try {
          const result = await this.fcm.send({ token: device.token, ...payload });
          if (isDeadRegistration(result)) {
            await this.prisma.riderDevice.deleteMany({ where: { id: device.id } });
            this.logger.log(`Dropped a dead push registration for rider ${riderId} (${result.reason}).`);
          }
        } catch (err) {
          this.logger.warn(`Push to one of rider ${riderId}'s devices failed: ${(err as Error).message}`);
        }
      }),
    );
  }
}
