import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** How long a location ping is kept. The privacy policy promises this figure (`docs/RIDER-APP.md` §7); change them together. */
export const PING_RETENTION_DAYS = 30;
const PING_RETENTION_MS = PING_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** How often the purge runs once it has started. */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000;
/**
 * The first run after boot. A process that is restarted more often than the
 * interval would otherwise never reach its first tick — but not so soon that
 * it competes with the start-up work, so ten minutes.
 */
export const FIRST_PURGE_DELAY_MS = 10 * 60 * 1000;

/**
 * Deletes location pings older than `PING_RETENTION_DAYS` (R4).
 *
 * **It has its own timer and reads no dispatch flag.** The purge used to
 * piggy-back on `DispatchService.tick`, which only runs while
 * `RIDER_DISPATCH_ENABLED` is on — so on any box with dispatch off (every
 * box, until riders are live) pings that riders' phones were already
 * sending were kept for ever, quietly breaking a retention promise the
 * privacy policy makes in writing. Whether jobs are being offered has
 * nothing to do with whether old location history may be kept, so this
 * service does not inject `ConfigService` at all;
 * `location-retention.spec.ts` pins that.
 *
 * `purge(now)` takes the instant and reads no clock (the M12 rule), so a
 * test computes the cutoff by hand.
 */
@Injectable()
export class RiderLocationRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RiderLocationRetentionService.name);
  private interval?: NodeJS.Timeout;
  private firstRun?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    const run = () => {
      // A slow delete must not stack a second one behind it.
      if (this.running) return;
      this.running = true;
      void this.purge(new Date())
        .catch((err) => this.logger.warn(`Location ping purge failed: ${(err as Error).message}`))
        .finally(() => {
          this.running = false;
        });
    };

    this.firstRun = setTimeout(run, FIRST_PURGE_DELAY_MS);
    this.interval = setInterval(run, PURGE_INTERVAL_MS);
    // Neither timer may keep the process (or a test run) alive.
    this.firstRun.unref();
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.firstRun) clearTimeout(this.firstRun);
    if (this.interval) clearInterval(this.interval);
    this.firstRun = undefined;
    this.interval = undefined;
  }

  /** Whether the recurring purge is armed. */
  isScheduled(): boolean {
    return this.interval !== undefined;
  }

  /**
   * Deletes every ping recorded **strictly before** `now − 30 days` and
   * returns how many. A ping exactly 30 days old is still inside the window:
   * the promise is "kept for 30 days", and the boundary is not the place to
   * be a day early.
   */
  async purge(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - PING_RETENTION_MS);
    const result = await this.prisma.riderLocationPing.deleteMany({ where: { recordedAt: { lt: cutoff } } });
    if (result.count > 0) {
      this.logger.log(`Purged ${result.count} location ping(s) recorded before ${cutoff.toISOString()}`);
    }
    return result.count;
  }
}
