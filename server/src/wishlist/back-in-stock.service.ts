import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { PUBLICLY_LISTED } from '../catalog/moderation';

const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
/** Most alerts one sweep sends; the rest wait for the next sweep. */
const BATCH = 500;

/**
 * Back-in-stock alerts (2026-12-13): a shopper who saved a listing that
 * sold out is told once when it can be bought again.
 *
 * One sweep does both halves, so no stock writer (seller edit, admin edit,
 * checkout, a cancellation that restocks) has to remember to call anything:
 * 1. **mark** — wishlist items whose listing has no stock left get
 *    `awaitingRestock`;
 * 2. **tell** — marked items whose listing is buyable again (live, not
 *    paused, stock on some option, shop not on a break) are unmarked, then
 *    the shopper gets one `account` notification (email + in-app as their
 *    preferences allow; `account` is never sent on WhatsApp).
 *
 * shortcut: a listing that sells out and is restocked between two sweeps
 * (15 minutes) is never marked, so nobody is told — move to a hook on the
 * stock writers if that starts to matter.
 */
@Injectable()
export class BackInStockService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackInStockService.name);
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: NotificationsDeliveryService,
  ) {}

  onModuleInit(): void {
    const run = () => {
      if (this.running) return;
      this.running = true;
      void this.sweep(new Date())
        .catch((err) => this.logger.warn(`Back-in-stock sweep failed: ${(err as Error).message}`))
        .finally(() => {
          this.running = false;
        });
    };
    this.interval = setInterval(run, SWEEP_INTERVAL_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
  }

  /** Returns how many items were marked and how many shoppers were told. */
  async sweep(now: Date): Promise<{ marked: number; told: number }> {
    const { count: marked } = await this.prisma.wishlistItem.updateMany({
      where: { awaitingRestock: false, product: { weightOptions: { none: { stock: { gt: 0 } } } } },
      data: { awaitingRestock: true },
    });

    const buyable: Prisma.ProductWhereInput = {
      ...PUBLICLY_LISTED,
      isAvailable: true,
      weightOptions: { some: { stock: { gt: 0 } } },
      vendor: { OR: [{ onBreakUntil: null }, { onBreakUntil: { lte: now } }] },
    };
    const ready = await this.prisma.wishlistItem.findMany({
      where: { awaitingRestock: true, product: buyable },
      select: {
        id: true,
        product: { select: { name: true, slug: true } },
        wishlist: { select: { userId: true, user: { select: { deletedAt: true } } } },
      },
      take: BATCH,
    });
    if (ready.length === 0) return { marked, told: 0 };

    // Unmark first: a message that fails is not retried, one that is sent is never sent twice.
    await this.prisma.wishlistItem.updateMany({
      where: { id: { in: ready.map((item) => item.id) }, awaitingRestock: true },
      data: { awaitingRestock: false },
    });

    let told = 0;
    for (const item of ready) {
      if (item.wishlist.user.deletedAt) continue;
      await this.delivery.deliver({
        userId: item.wishlist.userId,
        category: 'account',
        title: `${item.product.name} is back`,
        body: `Something on your wishlist can be ordered again: ${item.product.name}. Our makers work in small batches, so it may not last long.`,
        refType: 'product',
        refId: item.product.slug,
      });
      told += 1;
    }
    this.logger.log(`Back in stock: told ${told} shopper(s)`);
    return { marked, told };
  }
}
