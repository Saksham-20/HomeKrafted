import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderOnboardingService } from './rider.service';
import { RiderSettingsService } from './rider-settings.service';
import { SosNotifierService } from './sos-notifier.service';
import { RaiseSosDto } from './dto/raise-sos.dto';
import {
  SOS_DUPLICATE_WINDOW_MS,
  SOS_PING_MAX_AGE_MS,
  SosCoords,
  coordsForNewSos,
  coordsToRefresh,
  isRenotifyDue,
  sanitizeCoords,
} from './sos';

/**
 * `POST /rider/sos` — the rider's panic button (R4, §2.5).
 *
 * **It is available to a rider in any status.** A rider who has only
 * applied, or one who was just suspended, can still be in trouble on a
 * road; "you are not approved yet" is not a sentence a safety route says.
 * The class-level `@Roles('rider')` is the only gate.
 *
 * **It never refuses over an optional field** — see `sos.ts`. What it
 * can legitimately refuse is only "you are not a rider" (the role guard)
 * and "too many presses" (the throttle on the route, per rider and on top
 * of the platform's per-IP limit — `session-throttle.ts`).
 *
 * **The row is the source of truth.** It is committed before anybody is
 * told, and a notification failing changes nothing about it.
 *
 * **A repeat press tells the admins again only if the first press never
 * reached anybody** (R4 round 3). The coalescing window exists so an anxious
 * rider does not page every admin on every tap — but it decided that from the
 * *row*, and a row proves nothing about whether anyone was told: the first
 * press may have found no admin holding `riders`, lost its admin lookup, or
 * been cut off by a restart between the commit and the send. The rider, seeing
 * nothing happen, presses again, is answered `duplicate: true`, and the app
 * reads that as "your alert landed" — with nobody paged for up to ten
 * minutes. So a duplicate press looks for what the first one leaves behind
 * when it succeeds, an in-app inbox row for this alert (`refType: 'riderSos'`,
 * `refId` the alert's id), and re-runs the notification when there is none.
 * Once one row exists the window holds again, however often they press. A
 * repeat within fifteen seconds of the first is never judged (it may simply
 * have landed between the row's commit and the first press's own send).
 */
@Injectable()
export class RiderSosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riders: RiderOnboardingService,
    private readonly settings: RiderSettingsService,
    private readonly notifier: SosNotifierService,
  ) {}

  async raise(user: RequestUser, dto: RaiseSosDto) {
    const rider = await this.riders.resolveRider(user);
    const now = new Date();

    const sent = sanitizeCoords(dto.lat, dto.lng);

    // A job that is not this rider's is dropped, never refused — the
    // rider's own history is the only thing it may point at, and a stray
    // or stale id must not cost them their alert.
    const job =
      typeof dto.jobId === 'string' && dto.jobId.length > 0 && dto.jobId.length <= 64
        ? await this.prisma.deliveryJob.findFirst({
            where: { id: dto.jobId, riderId: rider.id },
            select: { id: true, jobNumber: true },
          })
        : null;

    // The fallback position is only fetched when the rider did not send one.
    const freshPing = sent ? null : await this.freshPing(rider.id, now);

    const { event, duplicate } = await this.prisma.$transaction(async (tx) => {
      // Serialises this rider's presses. Without it two taps landing
      // together both read "no open SOS in the last two minutes" and both
      // create one — and the duplicate rule is exactly the thing that
      // stops an anxious rider paging every admin twice.
      await tx.$queryRaw`SELECT id FROM "Rider" WHERE id = ${rider.id} FOR UPDATE`;

      const existing = await tx.riderSosEvent.findFirst({
        where: {
          riderId: rider.id,
          status: 'open',
          createdAt: { gt: new Date(now.getTime() - SOS_DUPLICATE_WINDOW_MS) },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existing) {
        const refreshed = coordsToRefresh({ lat: existing.lat, lng: existing.lng }, sent, freshPing);
        const row = refreshed
          ? await tx.riderSosEvent.update({ where: { id: existing.id }, data: { lat: refreshed.lat, lng: refreshed.lng } })
          : existing;
        return { event: row, duplicate: true };
      }

      const coords = coordsForNewSos(sent, freshPing);
      const row = await tx.riderSosEvent.create({
        data: { riderId: rider.id, jobId: job?.id ?? null, lat: coords?.lat ?? null, lng: coords?.lng ?? null },
      });
      return { event: row, duplicate: false };
    });

    // The first press of a burst tells anyone; a repeat only when the alert
    // is old enough to judge and nothing on record shows the first press did
    // (see the class comment — and `SOS_RENOTIFY_AFTER_MS` on why "old enough").
    const needsTelling =
      !duplicate ||
      (isRenotifyDue(event.createdAt, now) &&
        (await this.prisma.notification.findFirst({
          where: { refType: 'riderSos', refId: event.id },
          select: { id: true },
        })) === null);

    if (needsTelling) {
      // Awaiting is safe: `notifyAdmins` never throws, and what it awaits is
      // the in-app write.
      const account = await this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { name: true, phone: true },
      });
      // The alert's own job, not this press's: a retry may carry a different
      // (or no) `jobId`, and the message describes the row.
      const jobRef =
        job && job.id === event.jobId
          ? job.jobNumber
          : event.jobId
            ? ((await this.prisma.deliveryJob.findUnique({ where: { id: event.jobId }, select: { jobNumber: true } }))?.jobNumber ?? null)
            : null;
      await this.notifier.notifyAdmins({
        sosId: event.id,
        riderName: rider.fullName ?? account?.name ?? 'A rider',
        riderPhone: account?.phone ?? null,
        jobRef,
        coords: event.lat !== null && event.lng !== null ? { lat: event.lat, lng: event.lng } : null,
        vehicleType: rider.vehicleType,
        createdAt: event.createdAt,
      });
    }

    const [platformEmergency, supportPhone] = await Promise.all([
      this.settings.getEmergencyPhone(),
      this.settings.getSupportPhone(),
    ]);

    return {
      id: event.id,
      status: 'open' as const,
      createdAt: event.createdAt.toISOString(),
      // The rider's *own* emergency contact (given at onboarding) is who
      // they most want to reach; the platform's number (112 unless
      // overridden) is the floor for a rider who has not filled that in.
      emergencyContactPhone: rider.emergencyPhone ?? platformEmergency,
      supportPhone,
      duplicate,
    };
  }

  private async freshPing(riderId: string, now: Date): Promise<SosCoords | null> {
    const ping = await this.prisma.riderLocationPing.findFirst({
      where: { riderId, recordedAt: { gte: new Date(now.getTime() - SOS_PING_MAX_AGE_MS) } },
      orderBy: { recordedAt: 'desc' },
      select: { lat: true, lng: true },
    });
    return ping ? sanitizeCoords(ping.lat, ping.lng) : null;
  }
}
