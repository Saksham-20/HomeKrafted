import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAuditLogService } from './audit-log.service';
import { CreateFeaturedPlacementDto } from './dto/create-featured-placement.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
/** How often an ended placement is taken off the front. Buyers may see it up to this long past its end. */
const EXPIRY_INTERVAL_MS = 5 * 60 * 1000;
/** shortcut: newest 200 only, no paging — add paging when an admin needs older sales. */
const LIST_LIMIT = 200;

export type PlacementStatus = 'running' | 'ended' | 'removed';

/**
 * Paid featured placements (owner, 2026-12-13): a HomeKrafter pays
 * Homekrafted off the site, an admin records it here, and the listing is
 * featured until the paid period ends. **Admin-only** — nothing here is
 * offered or shown to HomeKrafters yet.
 *
 * The listing joins the ordinary featured set (`featured`, rank unset, so
 * after every ranked one until an admin places it on the Featured screen)
 * and carries `featuredUntil`. A listing an admin already featured with no
 * end keeps no end: a sale must never shorten an admin's own choice.
 */
@Injectable()
export class FeaturedPlacementsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeaturedPlacementsService.name);
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
  ) {}

  onModuleInit(): void {
    const run = () => {
      if (this.running) return;
      this.running = true;
      void this.expire(new Date())
        .catch((err) => this.logger.warn(`Featured placement expiry failed: ${(err as Error).message}`))
        .finally(() => {
          this.running = false;
        });
    };
    this.interval = setInterval(run, EXPIRY_INTERVAL_MS);
    this.interval.unref();
  }

  onModuleDestroy(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
  }

  /** Unfeatures every listing whose paid period ended at or before `now`. Returns how many. */
  async expire(now: Date): Promise<number> {
    const { count } = await this.prisma.product.updateMany({
      where: { featured: true, featuredUntil: { lte: now } },
      data: { featured: false, featuredRank: null, featuredUntil: null },
    });
    if (count > 0) this.logger.log(`Paid placement ended for ${count} listing(s)`);
    return count;
  }

  async list(now = new Date()) {
    const rows = await this.prisma.featuredPlacement.findMany({
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
      include: { product: { select: { name: true, featured: true, vendor: { select: { name: true } } } } },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        productId: row.productId,
        productName: row.product.name,
        vendorId: row.vendorId,
        vendorName: row.product.vendor?.name ?? 'Unknown maker',
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        amount: Number(row.amount),
        reference: row.reference,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
        status: placementStatus(row.endsAt, row.product.featured, now),
      })),
      totalAmount: rows.reduce((sum, row) => sum + Number(row.amount), 0),
    };
  }

  async create(adminUserId: string, dto: CreateFeaturedPlacementDto, now = new Date()) {
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      select: { id: true, vendorId: true, moderationStatus: true, featured: true, featuredUntil: true },
    });
    if (!product) throw new NotFoundException('No listing exists with that id.');
    // Selling a place on the front for a listing buyers cannot see takes money for nothing.
    if (product.moderationStatus !== 'active') {
      throw new BadRequestException('This listing is not live. Approve it before selling it a featured placement.');
    }

    const endsAt = new Date(now.getTime() + dto.days * DAY_MS);
    const featuredUntil = nextFeaturedUntil(product.featured, product.featuredUntil, endsAt);

    const placement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.featuredPlacement.create({
        data: {
          productId: product.id,
          vendorId: product.vendorId,
          startsAt: now,
          endsAt,
          amount: dto.amount,
          reference: dto.reference?.trim() || null,
          note: dto.note?.trim() || null,
          createdById: adminUserId,
        },
      });
      await tx.product.update({
        where: { id: product.id },
        data: { featured: true, featuredUntil },
        select: { id: true },
      });
      return created;
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'catalog.placement_sold',
      targetType: 'Product',
      targetId: product.id,
      metadata: { placementId: placement.id, days: dto.days, amount: dto.amount, endsAt: endsAt.toISOString() },
    });

    return (await this.list(now)).items.find((item) => item.id === placement.id);
  }
}

/** An admin's open-ended feature stays open-ended; otherwise the later of the two ends wins. */
export function nextFeaturedUntil(featured: boolean, current: Date | null, endsAt: Date): Date | null {
  if (featured && current === null) return null;
  if (featured && current && current > endsAt) return current;
  return endsAt;
}

export function placementStatus(endsAt: Date, featured: boolean, now: Date): PlacementStatus {
  if (endsAt <= now) return 'ended';
  return featured ? 'running' : 'removed';
}
