import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Seller } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { recordFeaturedPlacement } from '../catalog/featured-placement';
import type { AppConfig } from '../config/configuration';

/** The friend's shop counts as live at this many live listings. */
export const LIVE_LISTINGS_FOR_REWARD = 5;
/** Featured days each of the two makers gets when it does. */
export const REWARD_DAYS = 7;
/** Friends gone live that make a HomeKrafter a "Community maker". */
export const COMMUNITY_MAKER_AT = 3;

const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const LIVE = { moderationStatus: 'active' as const, isAvailable: true };

/**
 * "Bring a maker" (owner, 2026-12-13) — **no cash**. A HomeKrafter shares
 * `/sell?invite=CODE` (their `User.referralCode`); approval links the new
 * shop to them (`Seller.invitedBySellerId`). When the new shop has
 * `LIVE_LISTINGS_FOR_REWARD` live listings, **both** get `REWARD_DAYS`
 * featured days on their best live listing (a free `FeaturedPlacement`,
 * `createdById: 'system'`), and a HomeKrafter with `COMMUNITY_MAKER_AT`
 * such friends earns the "Community maker" achievement. An hourly sweep
 * does it, so no listing writer has to remember to.
 */
@Injectable()
export class MakerInvitesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MakerInvitesService.name);
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  onModuleInit(): void {
    const run = () => {
      if (this.running) return;
      this.running = true;
      void this.sweep(new Date())
        .catch((err) => this.logger.warn(`Bring-a-maker sweep failed: ${(err as Error).message}`))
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

  inviteLink(code: string): string {
    return `${this.config.get('siteUrl', { infer: true })}/sell?invite=${encodeURIComponent(code)}`;
  }

  /** `GET /seller/invites` — their link, and how each maker they brought is getting on. */
  async summary(seller: Seller) {
    const [user, friends, profile] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: seller.userId }, select: { referralCode: true } }),
      this.prisma.seller.findMany({
        where: { invitedBySellerId: seller.id },
        orderBy: { createdAt: 'desc' },
        select: { displayName: true, createdAt: true, inviteRewardedAt: true, vendorId: true },
      }),
      this.prisma.vendorProfile.findUnique({ where: { vendorId: seller.vendorId }, select: { communityMakerSince: true } }),
    ]);
    const counts = await this.liveCounts(friends.map((f) => f.vendorId));
    return {
      code: user.referralCode,
      link: this.inviteLink(user.referralCode),
      rewardDays: REWARD_DAYS,
      liveListingsForReward: LIVE_LISTINGS_FOR_REWARD,
      communityMakerAt: COMMUNITY_MAKER_AT,
      communityMaker: Boolean(profile?.communityMakerSince),
      friends: friends.map((f) => ({
        name: f.displayName,
        joinedAt: f.createdAt.toISOString(),
        liveListings: counts.get(f.vendorId) ?? 0,
        rewarded: Boolean(f.inviteRewardedAt),
      })),
    };
  }

  /** Rewards every invited shop that has gone live. Returns how many were rewarded. */
  async sweep(now: Date): Promise<number> {
    const pending = await this.prisma.seller.findMany({
      where: { invitedBySellerId: { not: null }, inviteRewardedAt: null, status: 'approved' },
      select: { id: true, displayName: true, userId: true, vendorId: true, invitedBySellerId: true },
      take: 200,
    });
    if (pending.length === 0) return 0;
    const counts = await this.liveCounts(pending.map((p) => p.vendorId));

    let rewarded = 0;
    for (const friend of pending) {
      if ((counts.get(friend.vendorId) ?? 0) < LIVE_LISTINGS_FOR_REWARD) continue;
      // Claim first, so a second sweep (or instance) can never reward twice.
      const claim = await this.prisma.seller.updateMany({
        where: { id: friend.id, inviteRewardedAt: null },
        data: { inviteRewardedAt: now },
      });
      if (claim.count === 0) continue;
      rewarded += 1;

      const inviter = await this.prisma.seller.findUnique({
        where: { id: friend.invitedBySellerId! },
        select: { id: true, userId: true, vendorId: true, status: true },
      });

      await this.feature(friend.vendorId, `Bring a maker: ${friend.displayName}'s shop went live`, now);
      await this.delivery.deliver({
        userId: friend.userId,
        category: 'account',
        title: 'Your shop is live, and featured for a week',
        body: `Your shop has ${LIVE_LISTINGS_FOR_REWARD} products on sale. As a welcome, your best product is featured on Homekrafted for the next ${REWARD_DAYS} days. Invite a maker you know from your portal and you'll both get the same.`,
      });

      if (inviter && inviter.status === 'approved') {
        await this.feature(inviter.vendorId, `Bring a maker: invited ${friend.displayName}`, now);
        await this.delivery.deliver({
          userId: inviter.userId,
          category: 'account',
          title: `${friend.displayName} is live — thank you`,
          body: `The maker you invited, ${friend.displayName}, now has a live shop. As a thank-you, your best product is featured on Homekrafted for the next ${REWARD_DAYS} days.`,
        });
        await this.maybeCommunityMaker(inviter, now);
      }
    }
    if (rewarded > 0) this.logger.log(`Bring a maker: rewarded ${rewarded} new shop(s)`);
    return rewarded;
  }

  /** Live listings per vendor. */
  private async liveCounts(vendorIds: string[]): Promise<Map<string, number>> {
    if (vendorIds.length === 0) return new Map();
    const rows = await this.prisma.product.groupBy({
      by: ['vendorId'],
      where: { vendorId: { in: vendorIds }, ...LIVE },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.vendorId, r._count._all]));
  }

  /** `REWARD_DAYS` free featured days on the vendor's best live listing; nothing when they have none live. */
  private async feature(vendorId: string, note: string, now: Date): Promise<void> {
    const best = await this.prisma.product.findFirst({
      where: { vendorId, ...LIVE },
      orderBy: [{ rating: 'desc' }, { reviewCount: 'desc' }, { createdAt: 'desc' }],
      select: { id: true },
    });
    if (!best) return;
    await recordFeaturedPlacement(
      this.prisma,
      { productId: best.id, vendorId, days: REWARD_DAYS, amount: 0, note, createdById: 'system' },
      now,
    );
  }

  private async maybeCommunityMaker(inviter: { id: string; userId: string; vendorId: string }, now: Date) {
    const live = await this.prisma.seller.count({
      where: { invitedBySellerId: inviter.id, inviteRewardedAt: { not: null } },
    });
    if (live < COMMUNITY_MAKER_AT) return;
    // A shop may have no profile row yet; the badge creates it.
    const existing = await this.prisma.vendorProfile.findUnique({
      where: { vendorId: inviter.vendorId },
      select: { communityMakerSince: true },
    });
    if (existing?.communityMakerSince) return;
    await this.prisma.vendorProfile.upsert({
      where: { vendorId: inviter.vendorId },
      create: { vendorId: inviter.vendorId, communityMakerSince: now },
      update: { communityMakerSince: now },
    });
    await this.delivery.deliver({
      userId: inviter.userId,
      category: 'account',
      title: "You're a Community maker",
      body: `${COMMUNITY_MAKER_AT} makers you invited now have live shops. Your shop page shows a "Community maker" badge, and you're first in line for Maker of the week.`,
    });
  }
}
