import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DeliveryJobStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderOnboardingService } from './rider.service';
import { SetDutyDto } from './dto/set-duty.dto';
import { RecordLocationDto } from './dto/record-location.dto';
import { demandCellFor, zoneCellFor } from './h3';

/** Statuses that count as "this rider is mid-delivery" — going offline is refused while any of these is theirs. */
const ACTIVE_JOB_STATUSES: DeliveryJobStatus[] = ['accepted', 'at_pickup', 'picked_up', 'at_drop'];

/** A ping older than this (relative to when the batch arrives) is not trusted for anything — §4's `POST /rider/location`. */
const PING_MAX_AGE_MS = 10 * 60 * 1000;
/** A ping worse than this accuracy is dropped rather than corrupting `Rider.lastLat/lastLng`. */
const PING_MAX_ACCURACY_M = 100;

const DELETION_PENDING_SENTENCE =
  'You have asked us to close your account, so you cannot go online. Cancel that request first if you want to keep riding.';

/**
 * §2.2's shift — going online/offline — and §4's location batch. Kept
 * apart from `RiderJobsService`: this is about the rider's own standing
 * state, not any one job.
 */
@Injectable()
export class RiderDutyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riders: RiderOnboardingService,
  ) {}

  /**
   * `POST /rider/duty`. Going online requires an `approved` rider and a
   * fresh location fix — **not** a clear cash balance: the cash limit
   * only filters which *offers* reach a rider (D9's "over the limit ⇒ no
   * new COD offers, prepaid still allowed"), it never keeps somebody from
   * going online at all. Going offline is refused while a job is still
   * theirs to finish.
   */
  async setDuty(user: RequestUser, dto: SetDutyDto) {
    const rider = await this.riders.resolveRider(user);

    if (dto.online) {
      if (rider.status !== 'approved') {
        throw new ConflictException('Only an approved rider can go online.');
      }
      // Asking to close the account took the rider offline and withdrew
      // their offers; going back online would undo the state the request's
      // checks (no cash owed, nothing in flight) described. Cancelling the
      // request is the way back, and a button hidden in the app is not a gate.
      if (rider.deletionRequestedAt) {
        throw new ConflictException(DELETION_PENDING_SENTENCE);
      }
      if (dto.lat === undefined || dto.lng === undefined) {
        throw new BadRequestException('A location fix is needed to go online.');
      }
      const now = new Date();
      // Guarded on the row, not just on the snapshot read above. `rider` is a
      // moment old: a deletion request (which forces `isOnline: false`) or an
      // admin's suspension can commit between that read and this write, and an
      // unguarded `update` by id then set `isOnline: true` on a rider who had
      // just been taken offline — online in every admin list, count and
      // geofence, though dispatch's own filters would never offer them work.
      const went = await this.prisma.rider.updateMany({
        where: { id: rider.id, status: 'approved', deletionRequestedAt: null },
        // `lastCell` (R7) rides with the fix it describes; `null` when the fix
        // cannot be placed, which is what "no cell computed" means everywhere.
        data: {
          isOnline: true,
          onlineSince: now,
          lastLat: dto.lat,
          lastLng: dto.lng,
          lastLocationAt: now,
          lastCell: zoneCellFor({ lat: dto.lat, lng: dto.lng }),
        },
      });
      if (went.count !== 1) {
        const current = await this.prisma.rider.findUnique({ where: { id: rider.id }, select: { status: true, deletionRequestedAt: true } });
        throw new ConflictException(
          current?.deletionRequestedAt
            ? DELETION_PENDING_SENTENCE
            : 'Only an approved rider can go online.',
        );
      }
    } else {
      const activeJob = await this.prisma.deliveryJob.findFirst({
        where: { riderId: rider.id, status: { in: ACTIVE_JOB_STATUSES } },
      });
      if (activeJob) {
        throw new ConflictException(
          'You have a delivery in progress — finish it (or ask support to reassign it) before going offline.',
        );
      }
      await this.prisma.rider.update({ where: { id: rider.id }, data: { isOnline: false, onlineSince: null } });
    }

    const updated = await this.prisma.rider.findUniqueOrThrow({ where: { id: rider.id } });
    return { isOnline: updated.isOnline, onlineSince: updated.onlineSince?.toISOString() };
  }

  /**
   * `POST /rider/location` — up to 50 pings at once. Anything stale or
   * imprecise is dropped before it ever reaches `RiderLocationPing` or
   * `Rider.lastLat/lastLng`, both of which dispatch and geofencing trust.
   *
   * **Location is kept only for a rider who is approved, online and not
   * asking to leave** (R4 round 3) — the rider privacy notice's promise:
   * "only while you are online or on a delivery … it stops when you go
   * offline". Nothing enforced it: a background task keeps posting until the
   * app next re-reads `/rider/me`, and a suspension or a deletion request
   * only flips a flag, so a suspended rider's phone kept having its position
   * stored, and an applicant who was never approved could write pings by
   * hand. Such a batch is **dropped and answered `accepted: 0`** with a 200,
   * not refused: the app deletes a batch the server has answered and keeps
   * retrying one it was refused, so a refusal would fill the phone's queue
   * with pings nobody may keep. Going offline mid-delivery is not possible
   * (`setDuty`), so a rider on a job is online and unaffected.
   *
   * **A ping's `jobId` is honoured only for the caller's own job** — an
   * unknown or somebody else's is stored as no job at all (the SOS route's
   * rule), never refused. A stray id used to fail the foreign key and take the
   * whole batch of real pings with it as a 500, and a rider could stamp
   * another rider's job with positions that then filled that job's trail in
   * the admin detail (newest 200 by `jobId`), displacing the real ones.
   */
  async recordLocation(user: RequestUser, dto: RecordLocationDto) {
    const rider = await this.riders.resolveRider(user);
    const now = new Date();

    if (rider.status !== 'approved' || !rider.isOnline || rider.deletionRequestedAt) {
      return { accepted: 0, total: dto.pings.length };
    }

    const usable = dto.pings.filter((ping) => {
      if (ping.accuracyM !== undefined && ping.accuracyM > PING_MAX_ACCURACY_M) return false;
      const recordedAt = new Date(ping.recordedAt);
      if (Number.isNaN(recordedAt.getTime())) return false;
      return now.getTime() - recordedAt.getTime() <= PING_MAX_AGE_MS;
    });

    if (usable.length === 0) {
      return { accepted: 0, total: dto.pings.length };
    }

    const claimedJobIds = [...new Set(usable.map((ping) => ping.jobId).filter((id): id is string => typeof id === 'string' && id.length > 0))];
    const ownJobIds = new Set(
      claimedJobIds.length === 0
        ? []
        : (
            await this.prisma.deliveryJob.findMany({
              where: { id: { in: claimedJobIds }, riderId: rider.id },
              select: { id: true },
            })
          ).map((job) => job.id),
    );

    await this.prisma.riderLocationPing.createMany({
      data: usable.map((ping) => ({
        riderId: rider.id,
        jobId: ping.jobId && ownJobIds.has(ping.jobId) ? ping.jobId : null,
        lat: ping.lat,
        lng: ping.lng,
        // R7: the res-9 demand bucket. A ping that cannot be placed is still
        // kept (with no cell) — a bad coordinate never costs the batch.
        cell: demandCellFor({ lat: ping.lat, lng: ping.lng }),
        accuracyM: ping.accuracyM,
        speedMps: ping.speedMps,
        recordedAt: new Date(ping.recordedAt),
      })),
    });

    const newest = usable.reduce((latest, ping) =>
      new Date(ping.recordedAt).getTime() > new Date(latest.recordedAt).getTime() ? ping : latest,
    );
    // Guarded on the stored fix, not just the newest ping in this batch —
    // an out-of-order or delayed batch (a slow/retried request carrying an
    // older buffered run that lands after a newer batch already updated
    // the row) must not regress `Rider.lastLat/lastLng`, which dispatch
    // and geofencing both trust as "where the rider is right now".
    await this.prisma.rider.updateMany({
      where: {
        id: rider.id,
        OR: [{ lastLocationAt: null }, { lastLocationAt: { lt: new Date(newest.recordedAt) } }],
      },
      // `lastCell` is written in the same guarded update as the fix it is the
      // cell of, so a stale batch that loses the guard cannot leave the two
      // disagreeing.
      data: {
        lastLat: newest.lat,
        lastLng: newest.lng,
        lastLocationAt: new Date(newest.recordedAt),
        lastCell: zoneCellFor({ lat: newest.lat, lng: newest.lng }),
      },
    });

    return { accepted: usable.length, total: dto.pings.length };
  }
}
