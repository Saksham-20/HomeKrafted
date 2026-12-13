import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { AdminSettingsService } from '../admin/settings.service';
import { MakerInvitesService, LIVE_LISTINGS_FOR_REWARD, REWARD_DAYS } from './maker-invites.service';
import { weeklyEmailDue } from './seller-weekly';

const CHECK_INTERVAL_MS = 15 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** `PlatformSetting` row holding the last week sent — not an admin setting, `AdminSettingsService` ignores it. */
const LAST_SENT_KEY = 'sellerWeekly.lastSentWeek';

/**
 * The Monday email to every approved HomeKrafter (owner, 2026-12-13):
 * their week's orders, this week's Maker of the week, and their "Bring a
 * maker" link with how their friends are doing. Sent through `deliver()`
 * as `account`, so their notification settings apply and it lands in
 * their in-app inbox too; the email button opens their invite page.
 */
@Injectable()
export class SellerWeeklyEmailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SellerWeeklyEmailService.name);
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly settings: AdminSettingsService,
    private readonly invites: MakerInvitesService,
  ) {}

  onModuleInit(): void {
    const run = () => {
      if (this.running) return;
      this.running = true;
      void this.sendIfDue(new Date())
        .catch((err) => this.logger.warn(`Weekly HomeKrafter email failed: ${(err as Error).message}`))
        .finally(() => {
          this.running = false;
        });
    };
    this.interval = setInterval(run, CHECK_INTERVAL_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
  }

  /** Sends this week's email when it is due and not yet sent. Returns how many HomeKrafters it went to. */
  async sendIfDue(now: Date): Promise<number> {
    const last = await this.prisma.platformSetting.findUnique({ where: { key: LAST_SENT_KEY } });
    const week = weeklyEmailDue(now, last?.value);
    if (!week) return 0;
    // Marked before sending: a crash halfway must not send the first half twice.
    await this.prisma.platformSetting.upsert({
      where: { key: LAST_SENT_KEY },
      create: { key: LAST_SENT_KEY, value: week, updatedBy: 'system' },
      update: { value: week, updatedBy: 'system' },
    });
    return this.sendAll(now);
  }

  /** Every approved HomeKrafter, now. Exposed for tests. */
  async sendAll(now: Date): Promise<number> {
    const [sellers, settings] = await Promise.all([
      this.prisma.seller.findMany({
        where: { status: 'approved', user: { deletedAt: null } },
        select: { id: true, userId: true, vendorId: true, user: { select: { referralCode: true } } },
      }),
      this.settings.get(),
    ]);
    const motw = settings.makerOfTheWeek;
    const motwName = motw
      ? (await this.prisma.vendor.findUnique({ where: { id: motw.vendorId }, select: { name: true } }))?.name
      : undefined;
    const since = new Date(now.getTime() - WEEK_MS);

    let sent = 0;
    for (const seller of sellers) {
      const [orders, friends, friendsLive] = await Promise.all([
        this.prisma.order.count({
          where: {
            placedAt: { gte: since },
            status: { notIn: ['pending_payment', 'cancelled'] },
            items: { some: { product: { vendorId: seller.vendorId } } },
          },
        }),
        this.prisma.seller.count({ where: { invitedBySellerId: seller.id } }),
        this.prisma.seller.count({ where: { invitedBySellerId: seller.id, inviteRewardedAt: { not: null } } }),
      ]);
      await this.delivery.deliver({
        userId: seller.userId,
        category: 'account',
        title: 'Your week on Homekrafted',
        body: weeklyBody({
          orders,
          isMakerOfWeek: motw?.vendorId === seller.vendorId,
          makerOfWeekName: motwName,
          link: this.invites.inviteLink(seller.user.referralCode),
          friends,
          friendsLive,
        }),
        refType: 'sellerInvites',
      });
      sent += 1;
    }
    this.logger.log(`Weekly HomeKrafter email: sent to ${sent}`);
    return sent;
  }
}

export interface WeeklyBodyInput {
  orders: number;
  isMakerOfWeek: boolean;
  makerOfWeekName?: string;
  link: string;
  friends: number;
  friendsLive: number;
}

/** The email's words, plain and short — written to a home cook, not a dashboard. */
export function weeklyBody(input: WeeklyBodyInput): string {
  const lines: string[] = [];
  if (input.isMakerOfWeek) {
    lines.push("You're this week's Maker of the week! Your shop leads the Homekrafted home page and our social posts this week.");
  } else if (input.makerOfWeekName) {
    lines.push(`This week's Maker of the week is ${input.makerOfWeekName}.`);
  }
  lines.push(
    input.orders > 0
      ? `This week you received ${input.orders} order${input.orders === 1 ? '' : 's'}.`
      : 'No new orders this week. Clear photos and a few lines on how you make each product help buyers choose you.',
  );
  lines.push(
    `Bring a maker you know: share your link ${input.link}. When their shop has ${LIVE_LISTINGS_FOR_REWARD} products on sale, you both get your best product featured for ${REWARD_DAYS} days.`,
  );
  if (input.friends > 0) {
    lines.push(
      `So far ${input.friends} maker${input.friends === 1 ? ' has' : 's have'} joined through your link, ${input.friendsLive} with a live shop.`,
    );
  }
  return lines.join('\n\n');
}
