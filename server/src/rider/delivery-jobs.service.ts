import * as crypto from 'crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryJob, Prisma } from '@prisma/client';
import { AppConfig } from '../config/configuration';
import { PrismaService } from '../prisma/prisma.service';
import { distanceKm } from '../common/geo';
import { zoneFor, zoneForCell } from './zones';
import { zoneCellFor } from './h3';
import { loadHeldCells } from './zone-cells';
import { ROAD_FACTOR } from './dispatch';
import { allocateCodAmount } from './cod-split';
import { payFor } from './rider-pay';
import { RiderSettingsService } from './rider-settings.service';
import { endedJobSentence, isDispatchableOrder, isEndedJob, notDispatchableSentence } from './dispatch-guards';

/**
 * Mints the `DeliveryJob` row(s) one kitchen's lines of one order need —
 * one job per (vendor, address) the same way `ShippingService`'s
 * `ensureConsignments` groups a `Consignment`, and for the same reason: a
 * parcel is one rider, one pickup, one drop, and a gift-recipient line to
 * a second address is a second parcel.
 *
 * **Not wired to the seller "packed" flow yet.** That is W1 — this
 * service exists so `POST /admin/deliveries` can dispatch a kitchen's
 * parcel by hand while the automatic hook is still to be built.
 *
 * **The order is locked while its jobs are written** (R4 round 3), the way
 * `cancelOrder` and `returnToCart` lock it before they flip its status: the
 * liveness check and the inserts happen under one `FOR UPDATE` on the `Order`
 * row, so an order cancelled a moment earlier is seen as cancelled and one
 * cancelled a moment later waits for the jobs to commit. Two callers creating
 * the same parcel's job are serialised by the same lock, which is why there is
 * no "catch P2002 and hand back the winner's row" branch any more — a failed
 * insert poisons a Postgres transaction, and the lock means the loser simply
 * finds the winner's job.
 *
 * **A parcel's job that has already ended is refused, never returned.** The
 * `@@unique(orderId, vendorId, addressId)` key means a cancelled or failed job
 * can never be replaced, and this used to answer such a call with the dead job
 * as though it were new — a 201 carrying a `cancelled` job, and an order that
 * looked dispatched and never would be.
 */
@Injectable()
export class DeliveryJobsService {
  private readonly logger = new Logger(DeliveryJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RiderSettingsService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async createForOrder(orderId: string, vendorId: string): Promise<DeliveryJob[]> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: { select: { vendorId: true } } } } },
    });
    if (!order) throw new NotFoundException('Order not found');

    const vendor = await this.prisma.vendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new NotFoundException('Vendor not found');

    const vendorItems = order.items.filter((item) => item.product?.vendorId === vendorId);
    if (vendorItems.length === 0) {
      throw new BadRequestException('This order has no lines from this kitchen.');
    }

    // This vendor's own share of the order's collectible cash (D9's ledger
    // is what actually gets paid; this is only what the rider is told to
    // collect). Split across *every* vendor on the order first, by each
    // vendor's own line subtotal — a two-kitchen COD order should not have
    // one rider collecting the whole thing.
    let vendorCodShare = 0;
    if (order.paymentMethod === 'cod') {
      const codTotal = Number(order.total) - Number(order.walletApplied);
      const subtotalByVendor = new Map<string, number>();
      for (const item of order.items) {
        const vid = item.product?.vendorId;
        if (!vid) continue;
        subtotalByVendor.set(vid, (subtotalByVendor.get(vid) ?? 0) + Number(item.price) * item.quantity);
      }
      const sortedVendorIds = [...subtotalByVendor.keys()].sort();
      const vendorShares = allocateCodAmount(
        sortedVendorIds.map((vid) => ({ key: vid, subtotal: subtotalByVendor.get(vid) as number })),
        codTotal,
      );
      vendorCodShare = vendorShares.get(vendorId) ?? 0;
    }

    // This vendor's own lines may still span more than one address (a
    // gift sent to somebody else). Split this vendor's own COD share
    // across its own address groups the same way.
    const addressIds = [...new Set(vendorItems.map((item) => item.addressId))].sort();
    const subtotalByAddress = addressIds.map((addressId) => ({
      key: addressId,
      subtotal: vendorItems
        .filter((item) => item.addressId === addressId)
        .reduce((sum, item) => sum + Number(item.price) * item.quantity, 0),
    }));
    const codByAddress = allocateCodAmount(subtotalByAddress, vendorCodShare);

    // R7. The pickup's res-7 cell is always written with the job (data has to
    // accumulate before anybody flips the flag); which geometry decides the
    // job's `zoneId` is `RIDER_ZONES_H3`. Off = the D5 circles, exactly as
    // before. On = the zone holding the pickup's cell — and a cell nobody holds
    // is no zone at all, which dispatch reads as "constrains nobody" (fail
    // open) and the admin coverage panel lists.
    const pickupCell = zoneCellFor({ lat: vendor.lat, lng: vendor.lng });
    let zoneId: string | null;
    if (this.config.get('rider.zonesH3', { infer: true }) === true) {
      zoneId = zoneForCell(pickupCell, await loadHeldCells(this.prisma));
    } else {
      const zones = await this.prisma.deliveryZone.findMany({ where: { isActive: true } });
      zoneId = zoneFor({ lat: vendor.lat, lng: vendor.lng }, zones)?.id ?? null;
    }
    const paySettings = await this.settings.get();

    // Everything that reads is done before the lock is taken, so the
    // transaction below holds the order for four quick statements, not for
    // the address lookups and the pay quote.
    const drafts: { addressId: string; data: Prisma.DeliveryJobUncheckedCreateInput }[] = [];
    for (const addressId of addressIds) {
      const address = await this.prisma.address.findUnique({ where: { id: addressId } });
      if (!address) continue;
      if (address.lat === null || address.lng === null) {
        throw new BadRequestException(
          'This address has no map pin; ask the buyer to pin it or deliver by hand.',
        );
      }

      const rawKm = distanceKm({ lat: vendor.lat, lng: vendor.lng }, { lat: address.lat, lng: address.lng });
      const roadKm = Math.round(rawKm * ROAD_FACTOR * 10) / 10;
      const codAmount = codByAddress.get(addressId) ?? 0;
      // Pay is quoted before anybody accepts: an offer that hides what it
      // pays is one a rider can only accept blind. This is the no-wait
      // figure; `RiderJobsService.pickedUp` recomputes it with the real
      // wait, which can only add to it.
      const quote = payFor({ distanceKm: roadKm, waitMinutes: 0, settings: paySettings });

      drafts.push({
        addressId,
        data: {
          jobNumber: mintJobNumber(),
          orderId,
          vendorId,
          addressId,
          zoneId,
          pickupLat: vendor.lat,
          pickupLng: vendor.lng,
          pickupCell,
          dropLat: address.lat,
          dropLng: address.lng,
          dropCell: zoneCellFor({ lat: address.lat, lng: address.lng }),
          distanceKm: roadKm,
          codAmount: codAmount > 0 ? codAmount : null,
          basePay: quote.basePay / 100,
          distancePay: quote.distancePay / 100,
          waitPay: 0,
          totalPay: quote.totalPay / 100,
          deliveryOtp: mintOtp(),
        },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

      // Re-read under the lock: the caller's own check (the admin screen
      // reads the order first) is a moment old by now.
      const current = await tx.order.findUnique({ where: { id: orderId }, select: { orderNumber: true, status: true } });
      if (!current) throw new NotFoundException('Order not found');
      if (!isDispatchableOrder(current.status)) {
        throw new ConflictException(notDispatchableSentence(current.orderNumber, current.status));
      }

      const existing = await tx.deliveryJob.findMany({
        where: { orderId, vendorId, addressId: { in: drafts.map((draft) => draft.addressId) } },
      });
      // Refuse before writing anything, so a parcel with one dead job and one
      // missing one does not end up half-created behind a 409.
      const ended = existing.find((job) => isEndedJob(job.status));
      if (ended) throw new ConflictException(endedJobSentence(ended.jobNumber, ended.status));

      const byAddress = new Map(existing.map((job) => [job.addressId, job]));
      const jobs: DeliveryJob[] = [];
      for (const draft of drafts) {
        // The idempotent case: this parcel already has a live job, and that
        // job is the answer. (Two callers cannot both get past here — the
        // order lock above serialises them.)
        const already = byAddress.get(draft.addressId);
        jobs.push(already ?? (await tx.deliveryJob.create({ data: draft.data })));
      }
      return jobs;
    });
  }
}

function mintJobNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomInt(0, 36 ** 5).toString(36).toUpperCase().padStart(5, '0');
  return `HKD-${yy}${mm}${dd}-${rand}`;
}

/** 4 random digits, crypto — the buyer's fallback proof of delivery (§2.3). */
function mintOtp(): string {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}
