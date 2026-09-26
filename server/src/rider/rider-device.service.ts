import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderOnboardingService } from './rider.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UnregisterDeviceDto } from './dto/unregister-device.dto';

/** One rider, five phones at most: a spare, a partner's, a second SIM's. The sixth registration retires the one not heard from longest. */
export const MAX_DEVICES_PER_RIDER = 5;

/**
 * A rider's push registrations (R6a): `PUT /rider/me/device` and `POST
 * /rider/me/device/unregister`.
 *
 * **No `RiderStatus` check.** Registering before approval is harmless — whether a
 * rider is *sent* anything is decided by dispatch eligibility, and a rider still
 * waiting for approval is never offered work — and a route that answered "you are
 * not approved yet" would make the app's first-run registration a thing that can
 * fail loudly for a person who has done nothing wrong.
 *
 * **A token is never returned, logged or audited.** These methods answer
 * `{ registered: true }` / `{ removed: boolean }` and nothing about the row, and
 * the token is read only to be compared or stored.
 *
 * **A token belongs to whoever holds the phone.** One handset passed from one rider
 * to the next must move to the person now signed in — the alternative is the first
 * rider hearing the second one's offers — so registering a token another rider holds
 * *moves* it, silently: a 409 saying "that belongs to somebody else" would tell a
 * stranger whose phone it had been. Unregistering is the opposite: it removes only
 * a row the caller holds.
 */
@Injectable()
export class RiderDeviceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riders: RiderOnboardingService,
  ) {}

  async register(user: RequestUser, dto: RegisterDeviceDto): Promise<{ registered: true }> {
    const rider = await this.riders.resolveRider(user);
    const now = new Date();
    const appVersion = dto.appVersion ? dto.appVersion : null;

    await this.prisma.$transaction(async (tx) => {
      // One rider's registrations are counted and trimmed under a lock on the rider
      // row, or two phones registering in the same instant both see room for a fifth.
      // (The same lock `reassign` and `deactivate` take, so the order is the shared one.)
      await tx.$queryRaw`SELECT id FROM "Rider" WHERE id = ${rider.id} FOR UPDATE`;

      // Upsert by token: a refresh updates `lastSeenAt` and the version, and a token that
      // another rider held is reassigned to the caller.
      await tx.riderDevice.upsert({
        where: { token: dto.token },
        create: { riderId: rider.id, token: dto.token, platform: dto.platform, appVersion, lastSeenAt: now },
        update: { riderId: rider.id, platform: dto.platform, appVersion, lastSeenAt: now },
      });

      const held = await tx.riderDevice.findMany({
        where: { riderId: rider.id },
        // Oldest first; `createdAt` then `id` so two rows registered in one millisecond still
        // have one answer between runs.
        orderBy: [{ lastSeenAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, token: true },
      });
      const excess = held.length - MAX_DEVICES_PER_RIDER;
      if (excess > 0) {
        // Never the one just registered: it is the newest by construction, and the filter keeps
        // that true even when clocks tie.
        const evict = held.filter((device) => device.token !== dto.token).slice(0, excess);
        await tx.riderDevice.deleteMany({ where: { id: { in: evict.map((device) => device.id) } } });
      }
    });

    return { registered: true };
  }

  async unregister(user: RequestUser, dto: UnregisterDeviceDto): Promise<{ removed: boolean }> {
    const rider = await this.riders.resolveRider(user);
    // Scoped to the caller in the `where`, so somebody else's token is an unknown one.
    const result = await this.prisma.riderDevice.deleteMany({ where: { token: dto.token, riderId: rider.id } });
    return { removed: result.count > 0 };
  }
}
