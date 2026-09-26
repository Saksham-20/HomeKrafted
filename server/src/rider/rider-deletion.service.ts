import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { DeliveryJobStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RequestUser } from '../common/types/jwt-payload.type';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { RiderOnboardingService } from './rider.service';
import { RequestDeletionDto } from './dto/request-deletion.dto';
import { deletionRefusalSentence } from './deletion-request';
import { ALERT_NAME_MAX, ALERT_REASON_MAX, plainLabel } from './notification-text';

/** Jobs a rider is still carrying — the same set `RiderDutyService` refuses to go offline over. */
const IN_FLIGHT: DeliveryJobStatus[] = ['accepted', 'at_pickup', 'picked_up', 'at_drop'];

const MAX_ADMINS_TOLD = 25;

const ADMIN_NOTICE_TITLE = 'A rider asked to close their account';

/**
 * An admin is told once per rider per day, however many times the rider asks
 * and takes the ask back — the request routes are throttled, and this is
 * what stops the throttle's budget from still being a page-the-whole-team
 * loop. The request itself is still recorded every time.
 */
const ADMIN_NOTICE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * The rider's side of "close my account" (R4, DPDP erasure).
 *
 * **Nothing is deleted here, and nothing is deleted automatically.** This
 * records that the rider asked (`Rider.deletionRequestedAt`) and takes
 * them offline; an admin fulfils it — see `AdminRidersService.deactivate`,
 * which is the only thing that ends an engagement. Statutory retention (KYC
 * for the engagement plus the legal period, proofs for 180 days) needs a
 * lawyer's answer before any row is erased, and a request handler that
 * erased on its own would decide that question by default.
 *
 * Any `RiderStatus` may call it — a rider who was rejected or deactivated
 * still has the right to ask.
 *
 * **The request takes the rider out of work, and the server keeps them
 * out.** The blockers below are checked once, when the rider asks, so the
 * state they describe (no cash owed, nothing in flight) has to *stay* true:
 * asking withdraws every offer the rider has not answered, and while
 * `deletionRequestedAt` is set the rider cannot go back online
 * (`RiderDutyService`), is not offered work (`DispatchService.offerNext`)
 * and cannot accept an offer already in their hands (`acceptOffer`). A
 * button hidden in the app is not a closed door. Cancelling the request is
 * how they ride again.
 *
 * **A request keeps the rider's push registrations (`RiderDevice`, R6a);
 * only `AdminRidersService.deactivate` removes them.** Taking the request
 * back must not silently stop the notifications the rider comes back to, and
 * nothing is pushed to them meanwhile anyway — dispatch offers them nothing
 * and an admin cannot assign them a job while the request stands.
 */
@Injectable()
export class RiderDeletionService {
  private readonly logger = new Logger(RiderDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly riders: RiderOnboardingService,
    private readonly delivery: NotificationsDeliveryService,
  ) {}

  async request(user: RequestUser, dto: RequestDeletionDto): Promise<{ requestedAt: string; alreadyRequested: boolean }> {
    const rider = await this.riders.resolveRider(user);

    // Idempotent: asking twice is the same ask. The blockers are *not*
    // re-checked — the first answer stands, and a rider whose account has
    // since picked up a delivery is an admin's business, not a reason to
    // pretend the request never happened.
    if (rider.deletionRequestedAt) {
      return { requestedAt: rider.deletionRequestedAt.toISOString(), alreadyRequested: true };
    }

    const [cash, jobsInFlight, pendingPayouts, pendingDeposits] = await Promise.all([
      this.prisma.riderCashEntry.aggregate({ where: { riderId: rider.id }, _sum: { amount: true } }),
      this.prisma.deliveryJob.count({ where: { riderId: rider.id, status: { in: IN_FLIGHT } } }),
      this.prisma.riderPayout.count({ where: { riderId: rider.id, status: 'pending' } }),
      this.prisma.riderDeposit.count({ where: { riderId: rider.id, status: 'pending' } }),
    ]);

    const refusal = deletionRefusalSentence({
      cashBalance: Number(cash._sum.amount ?? 0),
      jobsInFlight,
      pendingPayouts,
      pendingDeposits,
    });
    if (refusal) throw new ConflictException(refusal);

    const now = new Date();
    // One transaction: the claim, the offers withdrawn, and a last look for a
    // delivery. Guarded on `deletionRequestedAt: null`, so two taps cannot
    // both stamp a different instant — the loser re-reads and reports the
    // winner's.
    const claimed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.rider.updateMany({
        where: { id: rider.id, deletionRequestedAt: null },
        data: { deletionRequestedAt: now, isOnline: false, onlineSince: null },
      });
      if (result.count !== 1) return false;

      // The order is the same as `AdminRidersService.deactivate`'s, for the
      // same reason. Withdraw each unanswered offer with a guarded update
      // (a rider accepting at this instant either wins that row before us —
      // and the check below then finds their job — or loses it to us), then
      // look for a job in flight; finding one rolls the whole request back.
      const unanswered = await tx.deliveryOffer.findMany({
        where: { riderId: rider.id, status: 'offered' },
        select: { id: true, jobId: true },
      });
      for (const offer of unanswered) {
        const withdrawn = await tx.deliveryOffer.updateMany({
          where: { id: offer.id, status: 'offered' },
          data: { status: 'withdrawn', respondedAt: now },
        });
        // Only the job whose offer *we* withdrew goes back to the queue.
        if (withdrawn.count === 1) {
          await tx.deliveryJob.updateMany({ where: { id: offer.jobId, status: 'offered' }, data: { status: 'unassigned' } });
        }
      }

      const nowInFlight = await tx.deliveryJob.count({ where: { riderId: rider.id, status: { in: IN_FLIGHT } } });
      if (nowInFlight > 0) {
        throw new ConflictException(
          deletionRefusalSentence({ cashBalance: 0, jobsInFlight: nowInFlight, pendingPayouts: 0, pendingDeposits: 0 }) as string,
        );
      }
      return true;
    });
    if (!claimed) {
      const current = await this.prisma.rider.findUniqueOrThrow({ where: { id: rider.id }, select: { deletionRequestedAt: true } });
      return { requestedAt: (current.deletionRequestedAt ?? now).toISOString(), alreadyRequested: true };
    }

    void this.tellAdmins(rider.id, rider.fullName ?? 'A rider', dto.reason);
    return { requestedAt: now.toISOString(), alreadyRequested: false };
  }

  async cancel(user: RequestUser): Promise<{ cancelled: true }> {
    const rider = await this.riders.resolveRider(user);
    // Once an admin has closed the account the request has been answered, and
    // taking it back would clear the only record that it was ever asked for.
    if (rider.status === 'deactivated' && rider.deletionRequestedAt) {
      throw new ConflictException('An admin has already completed this request, so it cannot be cancelled.');
    }
    const result = await this.prisma.rider.updateMany({
      where: { id: rider.id, deletionRequestedAt: { not: null }, status: { not: 'deactivated' } },
      data: { deletionRequestedAt: null },
    });
    if (result.count !== 1) {
      throw new ConflictException('You have not asked us to close your account, so there is nothing to cancel.');
    }
    return { cancelled: true };
  }

  /**
   * Tells the admins who hold `riders` that somebody asked. Ordinary
   * `deliver()` path (preferences apply — this is a queue item, not a
   * safety alert), and it is where the optional reason travels, because
   * the reason is stored nowhere else. Never throws.
   */
  private async tellAdmins(riderId: string, name: string, reason?: string): Promise<void> {
    try {
      // Once a day per rider (see `ADMIN_NOTICE_COOLDOWN_MS`). Read from the
      // inbox rows earlier notices left: if none was recorded, none reached
      // anybody, and telling them now spams nobody.
      const recent = await this.prisma.notification.findFirst({
        where: {
          refType: 'rider',
          refId: riderId,
          title: ADMIN_NOTICE_TITLE,
          createdAt: { gt: new Date(Date.now() - ADMIN_NOTICE_COOLDOWN_MS) },
        },
        select: { id: true },
      });
      if (recent) return;

      const admins = await this.prisma.user.findMany({
        where: { role: 'admin', suspended: false, adminScopes: { has: 'riders' } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
        take: MAX_ADMINS_TOLD,
      });
      // Both are typed by the rider and go out as plain text on SMS and
      // WhatsApp (`notification-text.ts`).
      const who = plainLabel(name, ALERT_NAME_MAX) || 'A rider';
      const why = plainLabel(reason, ALERT_REASON_MAX);
      for (const admin of admins) {
        await this.delivery.deliver({
          userId: admin.id,
          category: 'account',
          title: ADMIN_NOTICE_TITLE,
          body:
            `${who} asked to close their rider account.` +
            (why ? ` Their reason: ${why}` : '') +
            ' Find them in the Riders list under deletion requests.',
          refType: 'rider',
          refId: riderId,
        });
      }
    } catch (err) {
      this.logger.warn(`Could not tell admins about rider ${riderId}'s deletion request: ${String(err)}`);
    }
  }
}
