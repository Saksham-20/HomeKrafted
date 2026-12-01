import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DeliveryJobStatus, OrderDeliveryMode, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { computeCashback, computeShipping } from '../common/pricing/pricing.util';
import { RawCartItem, resolveCartLines } from '../common/pricing/resolve-cart-line';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { WalletService } from '../wallet/wallet.service';
import { LaundryService } from '../laundry/laundry.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminAuditLogService } from '../admin/audit-log.service';
import { OrderNotificationsService } from './order-notifications.service';
import { AdminSettingsService } from '../admin/settings.service';
import { foodComingSoon } from '../common/food-orders';
import { CreateOrderDto } from './dto/create-order.dto';
import { ListOrdersQueryDto } from './dto/list-orders.query.dto';
import { mapOrder, orderStatusToFrontend } from './order.mapper';
import { toOrderHistoryEntry, toLaundryHistoryEntry } from './order-history.util';
import { isPurchasable, unavailableReason } from '../catalog/moderation';
import { JOB_WITH_RELATIONS_INCLUDE } from '../rider/rider-jobs.types';
import { mapDeliveryForBuyer } from '../rider/rider-jobs.mapper';
import { assertSameMaker, assertSingleMakerCart } from '../cart/one-maker-cart';
import {
  CAMPUS_DROP_MAX_LENGTH,
  ISB_ADDRESS_LABEL,
  ISB_CAMPUS_ADDRESS,
  campusAwareShippingFee,
  deliveryModeFromWire,
  isCampusDelivery,
} from '../common/delivery/isb-campus';
import { planDelivery } from '../common/delivery/slots';

const ORDER_INCLUDE = { items: true, shipments: true } satisfies Prisma.OrderInclude;

/** Least-advanced-first, for picking which job to surface on a multi-kitchen order — see `deliveryForBuyer`. */
const JOB_STATUS_RANK: Record<DeliveryJobStatus, number> = {
  unassigned: 0,
  offered: 1,
  accepted: 2,
  at_pickup: 3,
  picked_up: 4,
  at_drop: 5,
  failed: 6,
  delivered: 7,
  cancelled: 8,
  returned: 8,
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    private readonly idempotency: IdempotencyService,
    private readonly laundryService: LaundryService,
    private readonly notifications: NotificationsService,
    private readonly orderNotifications: OrderNotificationsService,
    private readonly auditLog: AdminAuditLogService,
    private readonly settings: AdminSettingsService,
  ) {}

  /**
   * Creates an order from the caller's current `Cart` — never from
   * anything client-submitted. Every line's price is recomputed fresh
   * from the DB (`resolveCartLines`, the same function `CartService.getCart`
   * uses, so a shopper's cart preview and what they're actually charged
   * can never disagree), snapshotted onto `OrderItem.price` (and its
   * `sellerAmount`/`commissionAmount`/`gstAmount` split) so the order
   * doesn't drift if the catalog price or the commission rate changes
   * later. Stock is validated
   * up front and then re-validated + decremented atomically inside the
   * transaction (`updateMany` with a `stock: { gte }` guard) to close the
   * race where two requests could otherwise both pass the pre-check.
   *
   * Status starts at `pending_payment` — this milestone does not move
   * money. `walletApplied` records the shopper's payment-method *intent*
   * only; M8.2 owns the actual wallet debit / Razorpay capture and the
   * `pending_payment` -> `placed` transition (see `order.mapper.ts`'s doc
   * comment on the status enum).
   */
  /**
   * `idempotencyKey` matters more here than anywhere else on this service.
   *
   * Until the 2026-08-07 audit, this endpoint had none — and the *only*
   * thing standing between a shopper and a duplicate purchase was
   * `CheckoutClient`'s `placing` boolean, which is a React state update
   * and therefore not a lock. Three programmatic clicks in one task
   * produced three real orders, three stock decrements and three wallet
   * debits: ₹894 taken for one ₹298 purchase. A mouse double-click did
   * not reproduce it only because React happened to re-render in the
   * ~50 ms between the two clicks — which is a timing accident, not a
   * guard. Held Enter on a focused button, a slow render, or a client
   * retry over a flaky connection all land in the same place.
   *
   * `POST /orders/:id/pay` was already idempotent, which made this look
   * covered from the server side. It was not: paying twice was prevented,
   * *ordering* twice was not, and each duplicate order carried its own
   * payable total.
   */
  async create(userId: string, dto: CreateOrderDto, idempotencyKey?: string) {
    // Before any validation. The first call empties the cart, so a
    // sequential replay would otherwise fail the "Cart is empty" check
    // below and return a 400 for an order that actually succeeded.
    if (idempotencyKey) {
      const replayed = await this.idempotency.replay<ReturnType<typeof mapOrder>>(
        userId,
        'orders.create',
        idempotencyKey,
      );
      if (replayed) return replayed;
    }

    const cart = await this.prisma.cart.findUnique({ where: { userId } });
    if (!cart) throw new BadRequestException('Cart is empty');

    const rawItems: RawCartItem[] = await this.prisma.cartItem.findMany({ where: { cartId: cart.id } });
    if (rawItems.length === 0) throw new BadRequestException('Cart is empty');

    /**
     * Two different questions, and they used to be one.
     *
     * `shipsToRecipient` decides *where the parcel goes* — it rewrites
     * every line's address to the recipient's. `isGift` records that the
     * buyer asked for gifting at all, which since the product page's
     * "Make it a gift" block became real controls includes the case of a
     * **message card on an order the buyer keeps** and hands over
     * themselves. Collapsing the two meant a message could only be
     * attached to a parcel posted to somebody else, so the card button
     * had nothing to write to for the commonest gift there is.
     *
     * `recipientAddressId` stays the switch, and it is still checked for
     * ownership: a gift shipment may only go to an address on the
     * caller's own account.
     */
    const shipsToRecipient = !!dto.gift?.recipientAddressId;
    const isGift = !!dto.gift;
    if (shipsToRecipient) {
      const recipientAddress = await this.prisma.address.findUnique({
        where: { id: dto.gift!.recipientAddressId! },
      });
      // `archivedAt` here and at every other point an address is *chosen*
      // (2026-09-06). A deleted address is archived rather than removed,
      // so without this a stale tab — or a client that cached the list
      // before the delete — posts an id the buyer has already thrown away
      // and the parcel goes to it.
      if (!recipientAddress || recipientAddress.userId !== userId || recipientAddress.archivedAt) {
        throw new NotFoundException('Gift recipient address not found');
      }
    }

    /**
     * Hand-delivery onto the ISB campus (2026-09-17, owner).
     *
     * The destination is written here, from `ISB_CAMPUS_ADDRESS`, and
     * every per-item address and `defaultAddressId` is ignored for these
     * orders — see `common/delivery/isb-campus.ts` for why taking it from
     * the request would make free hand-delivery claimable for an address
     * nobody is going to walk to.
     */
    const deliveryMode = deliveryModeFromWire(dto.deliveryMode);
    const campusAddressId = isCampusDelivery(deliveryMode)
      ? await this.resolveCampusAddress(userId, dto)
      : undefined;

    const defaultAddress =
      dto.defaultAddressId || campusAddressId
        ? undefined
        : await this.prisma.address.findFirst({ where: { userId, isDefault: true, archivedAt: null } });
    const fallbackAddressId = campusAddressId ?? dto.defaultAddressId ?? defaultAddress?.id;

    // The rate is read once here and carried through the whole create —
    // never re-read mid-function — so a line priced against it and the
    // `subtotal`/`total` summed from those lines can never straddle an
    // admin's settings change mid-request.
    const rate = await this.settings.getCommissionRate();
    const resolvedLines = await resolveCartLines(this.prisma, rawItems, rate);

    // A basket filled before food was switched to "coming soon" must not
    // check out through the back door (`common/food-orders.ts`).
    if (resolvedLines.some((line) => line.kind === 'food') && !(await this.settings.get()).foodOrdersOpen) {
      throw foodComingSoon();
    }

    const addressIdByItemId = new Map<string, string>();
    for (const item of rawItems) {
      const addressId = campusAddressId
        ? // A campus order goes to the campus, whatever the basket says —
          // including over a gift recipient's address, since we are the
          // ones carrying it and we carry it to one place.
          campusAddressId
        : shipsToRecipient
          ? dto.gift!.recipientAddressId!
          : (item.addressId ?? fallbackAddressId);
      if (!addressId) {
        throw new BadRequestException(
          `No shipping address for cart item ${item.id} — assign one via POST /cart/items/:id/address or pass defaultAddressId`,
        );
      }
      addressIdByItemId.set(item.id, addressId);
    }

    const distinctAddressIds = [...new Set(addressIdByItemId.values())];
    const ownedAddresses = await this.prisma.address.findMany({
      where: { id: { in: distinctAddressIds }, userId, archivedAt: null },
    });
    if (ownedAddresses.length !== distinctAddressIds.length) {
      throw new NotFoundException('One or more shipping addresses were not found on this account');
    }

    // Stock pre-check (fast-fail before opening a transaction) — the
    // transaction below re-checks + decrements atomically, which is the
    // actual race-safe guard. Batch-fetch every sku in one query (not one
    // findUnique per line) so an N-item cart stays a single round-trip.
    const stockSkus = rawItems.filter((i) => i.productId && i.sku).map((i) => i.sku!);
    if (stockSkus.length > 0) {
      const weights = await this.prisma.weightOption.findMany({
        where: { sku: { in: stockSkus } },
        select: { sku: true, stock: true },
      });
      const stockBySku = new Map(weights.map((w) => [w.sku, w.stock]));
      for (const item of rawItems) {
        if (item.productId && item.sku) {
          const stock = stockBySku.get(item.sku);
          if (stock === undefined || stock < item.quantity) {
            throw new BadRequestException(`Insufficient stock for ${item.sku}`);
          }
        }
      }
    }

    const subtotal = resolvedLines.reduce((sum, l) => sum + l.lineTotal, 0);
    // The fee the buyer saw on their basket, read from the same settings.
    // Zero for a campus order whatever the platform charges — "no
    // delivery cost" is the offer, not a side effect of `deliveryFee`
    // happening to be 0 today (`common/delivery/isb-campus.ts`).
    const platform = await this.settings.get();
    // Date, slot and express (2026-11-29). Validated before the
    // transaction opens, like stock: a refused slot costs no lock.
    const deliveryPlan = planDelivery({
      scheduled: resolvedLines.some((line) => line.scheduledDelivery),
      campus: isCampusDelivery(deliveryMode),
      express: dto.express ?? false,
      shipments: dto.shipments ?? [],
      addressIds: distinctAddressIds,
      expressFee: platform.expressDeliveryFee,
      now: new Date(),
    });
    const shippingFee =
      campusAwareShippingFee(deliveryMode, computeShipping(subtotal, platform)) + deliveryPlan.expressFee;
    // 0 since 2026-09-19 (`CASHBACK_RATE`). Still snapshotted onto the order
    // so the credit and reversal paths keep reading one stored figure.
    const cashbackEarned = computeCashback(subtotal);
    const total = subtotal + shippingFee;
    const walletApplied = dto.paymentMethod === 'wallet' ? total : 0;


    // With no key this is exactly the previous behaviour — `run` falls
    // through to a plain `$transaction`.
    return this.idempotency.run(userId, 'orders.create', idempotencyKey, async (tx) => {
      // Defense-in-depth, not the gate — `CartService` locks and checks
      // this on every insert, so a basket should never reach this point
      // spanning two makers. Re-derived here, against the committed state
      // at the moment the order is actually built, rather than trusted
      // from whatever passed on the way in.
      await assertSingleMakerCart(tx, cart.id);

      for (const item of rawItems) {
        if (item.productId && item.sku) {
          const result = await tx.weightOption.updateMany({
            where: { sku: item.sku, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (result.count === 0) {
            throw new ConflictException(`Insufficient stock for ${item.sku} — try again`);
          }
        }
      }

      const orderNumber = await this.generateOrderNumber(tx);

      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          status: 'pending_payment',
          shippingAddressIds: distinctAddressIds,
          giftIsGift: isGift,
          giftRecipientName: dto.gift?.recipientName,
          giftRecipientAddressId: shipsToRecipient ? dto.gift!.recipientAddressId! : undefined,
          giftHidePrice: dto.gift?.hidePrice ?? false,
          giftMessage: dto.gift?.message,
          subtotal,
          shippingFee,
          total,
          walletApplied,
          cashbackEarned,
          paymentMethod: dto.paymentMethod,
          deliveryMode,
          expressDelivery: deliveryPlan.express,
          items: {
            create: rawItems.map((item, index) => {
              const resolved = resolvedLines[index];
              return {
                productId: item.productId ?? undefined,
                sku: resolved.sku ?? undefined,
                hamperId: item.hamperId ?? undefined,
                name: resolved.name,
                quantity: item.quantity,
                // What the buyer is charged, per unit — base + commission + GST.
                price: resolved.unitPrice,
                // The split behind it, snapshotted at checkout (2026-09-16).
                // A payout later sums `sellerAmount` directly rather than
                // re-deriving it against whatever rate is configured on the
                // day it's requested — the same reason `commissionPct`/
                // `gstPct` are the rates *applied* to this line, not a
                // pointer back to the live setting.
                sellerAmount: resolved.unitSellerAmount,
                commissionAmount: resolved.unitCommission,
                gstAmount: resolved.unitGst,
                commissionPct: resolved.commissionPct,
                gstPct: resolved.gstPct,
                addressId: addressIdByItemId.get(item.id)!,
                giftWrap: item.giftWrap,
              };
            }),
          },
          shipments: {
            create: distinctAddressIds.map((addressId) => {
              const { deliveryDate, deliverySlot } = deliveryPlan.byAddress.get(addressId) ?? {};
              return { addressId, deliveryDate: deliveryDate ? new Date(deliveryDate) : undefined, deliverySlot };
            }),
          },
        },
        include: ORDER_INCLUDE,
      });

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      // Both sides hear about it. Fired inside the callback but never
      // awaited: a placed order must not roll back because a message
      // failed to send. Inside rather than after, so a *replayed* key
      // returns the stored result without messaging the kitchen a second
      // time about an order it already has.
      void this.orderNotifications.notifyHomeKraftersOfNewOrder(order.id);
      void this.orderNotifications.notifyBuyerOfStatus(order.id, order.status);

      // The mapped DTO is what gets stored against the key, matching
      // `payWithWallet`/`refundOrder`. Storing the raw row instead would
      // put Prisma `Decimal`s and `Date`s through a JSON round trip and
      // hand a replay a differently-shaped body than the first call.
      return mapOrder(order);
    });
  }

  async list(userId: string, query: ListOrdersQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId },
        include: ORDER_INCLUDE,
        orderBy: { placedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where: { userId } }),
    ]);
    return { items: rows.map(mapOrder), page, pageSize, total };
  }

  /** Owner-scoped: 404s (not 403) when the order exists but belongs to someone else — never confirms/denies existence to a non-owner. */
  async getById(userId: string, id: string) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!order || order.userId !== userId) throw new NotFoundException('Order not found');
    const mapped = mapOrder(order);
    const delivery = await this.deliveryForBuyer(id);
    return delivery ? { ...mapped, delivery } : mapped;
  }

  /**
   * R2 (docs/RIDER-APP.md) — the own-fleet rider's status, first name and
   * (until delivered) the delivery OTP, for `GET /orders/:id`'s
   * `delivery` field. `undefined` when no `DeliveryJob` exists for this
   * order — the ordinary case for every order the fleet never touched.
   *
   * A multi-kitchen order can carry more than one job; the **least
   * advanced** one is surfaced (a failed or still-in-progress parcel is
   * what the buyer needs to see, not a sibling kitchen's already-
   * delivered one) — the same "weakest job" reasoning
   * `DeliveryOrderReconcileService` uses for the order's own status.
   */
  /**
   * The buyer's ISB campus address, created on first use and updated
   * after (2026-09-17).
   *
   * **One row per buyer, not one per order.** It carries
   * `ISB_ADDRESS_LABEL`, so a buyer who orders to campus every week ends
   * up with one "ISB campus" entry in their address book rather than
   * fifteen identical ones.
   *
   * The street lines come from `ISB_CAMPUS_ADDRESS` and never from the
   * request. **Nothing here is required of the buyer** since 2026-09-17:
   * `campusDrop` was mandatory while checkout asked for it, and is now
   * accepted-if-sent so a native client already in somebody's hands is
   * not refused. Where to hand it over is `Order.pickupSpot`, written by
   * an admin once it is packed.
   */
  private async resolveCampusAddress(userId: string, dto: CreateOrderDto): Promise<string> {
    // The buyer is no longer asked where on campus (2026-09-17, owner) —
    // an admin writes `Order.pickupSpot` once the parcel is packed and the
    // buyer is emailed it. A client that still sends one is honoured
    // rather than refused.
    const drop = dto.campusDrop?.trim();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, phone: true },
    });
    const phone = dto.campusPhone?.trim() || user?.phone?.trim();
    if (!phone) {
      // Refused with the fix in the sentence, rather than writing a
      // parcel nobody can ring the door for.
      throw new BadRequestException(
        'Add a phone number we can ring when we reach the campus, or save one to your account.',
      );
    }

    const fields = {
      label: ISB_ADDRESS_LABEL,
      recipientName: user?.name?.trim() || 'ISB campus delivery',
      phone,
      line1: ISB_CAMPUS_ADDRESS.line1,
      line2: drop ? drop.slice(0, CAMPUS_DROP_MAX_LENGTH) : null,
      city: ISB_CAMPUS_ADDRESS.city,
      state: ISB_CAMPUS_ADDRESS.state,
      pincode: ISB_CAMPUS_ADDRESS.pincode,
      country: ISB_CAMPUS_ADDRESS.country,
    };

    // `archivedAt: null` like every other point an address is chosen
    // (2026-09-06): a buyer who deleted their campus entry gets a fresh
    // one rather than an order pointing at something they threw away.
    const existing = await this.prisma.address.findFirst({
      where: { userId, label: ISB_ADDRESS_LABEL, archivedAt: null },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.address.update({ where: { id: existing.id }, data: fields });
      return existing.id;
    }
    const created = await this.prisma.address.create({
      data: { ...fields, userId },
      select: { id: true },
    });
    return created.id;
  }

  private async deliveryForBuyer(orderId: string) {
    const jobs = await this.prisma.deliveryJob.findMany({
      where: { orderId },
      include: JOB_WITH_RELATIONS_INCLUDE,
    });
    if (jobs.length === 0) return undefined;
    const weakest = jobs.reduce((min, job) => (JOB_STATUS_RANK[job.status] < JOB_STATUS_RANK[min.status] ? job : min), jobs[0]!);
    return mapDeliveryForBuyer(weakest);
  }

  /**
   * Put a past order back in the cart (M15).
   *
   * Server-side rather than "loop `addItem` in the browser", because a
   * home kitchen's catalogue moves under you: by the time someone
   * reorders, an item may be out of stock, paused for the day
   * (`isAvailable`), delisted by a moderator, or missing the exact weight
   * they bought. Each line is checked against *today's* catalogue and
   * either added or **skipped with a reason the UI can show** — a reorder
   * that silently drops half the order is worse than one that says which
   * half.
   *
   * Partial success is the expected outcome, not an error: adding three
   * of four things and naming the fourth is what the buyer wants.
   */
  async reorder(userId: string, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || order.userId !== userId) throw new NotFoundException('Order not found');

    const cart = await this.getOrCreateCartForUser(userId);
    const added: { name: string; quantity: number }[] = [];
    const skipped: { name: string; reason: string }[] = [];
    const foodOrdersOpen = (await this.settings.get()).foodOrdersOpen;

    for (const item of order.items) {
      if (!item.productId || !item.sku) {
        // A hamper line. The builder is behind `FEATURES.hamperBuilder`
        // and a hamper is a composed thing, not a SKU — rebuilding one
        // belongs to the builder, not here.
        skipped.push({ name: item.name, reason: "Hampers can't be reordered — build a new one" });
        continue;
      }

      const product = await this.prisma.product.findUnique({
        where: { id: item.productId },
        include: { weightOptions: true },
      });
      if (!product) {
        skipped.push({ name: item.name, reason: 'No longer sold' });
        continue;
      }
      // Allowlist — `=== 'hidden'` before M22, which would have let a
      // reorder pull a pending or rejected listing straight into a cart,
      // past every browse filter.
      if (!isPurchasable(product.moderationStatus)) {
        skipped.push({ name: product.name, reason: unavailableReason(product.moderationStatus) });
        continue;
      }
      if (product.kind === 'food' && !foodOrdersOpen) {
        skipped.push({ name: product.name, reason: 'Food orders are coming soon' });
        continue;
      }
      if (!product.isAvailable) {
        skipped.push({ name: product.name, reason: "The HomeKrafter isn't making this today" });
        continue;
      }

      const weight = product.weightOptions.find((w) => w.sku === item.sku);
      if (!weight) {
        skipped.push({ name: product.name, reason: 'That size is no longer offered' });
        continue;
      }

      // One basket, one maker (`one-maker-cart.ts`) — a reorder is a second
      // write path into the same cart, so without this it could silently
      // rebuild a basket spanning two vendors, which a fresh
      // `POST /cart/items` call could never do. Skipped like every other
      // reason above rather than failing the whole reorder.
      try {
        await assertSameMaker(this.prisma, cart.id, product.vendorId);
      } catch (err) {
        if (err instanceof ConflictException) {
          skipped.push({ name: product.name, reason: 'From a different maker than what is already in your basket' });
          continue;
        }
        throw err;
      }

      const existing = await this.prisma.cartItem.findFirst({
        where: { cartId: cart.id, productId: product.id, sku: item.sku },
      });
      const wanted = (existing?.quantity ?? 0) + item.quantity;
      if (wanted > weight.stock) {
        skipped.push({
          name: product.name,
          reason: weight.stock === 0 ? 'Out of stock' : `Only ${weight.stock} left`,
        });
        continue;
      }

      if (existing) {
        await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: wanted } });
      } else {
        await this.prisma.cartItem.create({
          data: { cartId: cart.id, productId: product.id, sku: item.sku, quantity: item.quantity },
        });
      }
      added.push({ name: product.name, quantity: item.quantity });
    }

    if (added.length > 0) {
      await this.prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
    }

    return { added, skipped };
  }

  // -------------------------------------------------------------------
  // Cancellation & returns (M15)
  //
  // `RefundStatus.requested` had been in the enum since M8 with nothing
  // in the product able to reach it. A buyer whose order went wrong had
  // exactly one option — open a support ticket that, until this same
  // milestone, no admin surface could read.
  // -------------------------------------------------------------------

  /**
   * Statuses a buyer may still cancel from. The line is drawn at
   * `packed`: once a home cook has cooked and boxed it, the cost of a
   * cancellation lands on them, not on a warehouse. After that the path
   * is a return.
   */
  private static readonly CANCELLABLE: ReadonlySet<string> = new Set([
    'pending_payment',
    'placed',
    'confirmed',
  ]);

  /** How long after delivery a return can be raised. Food — short by nature. */
  private static readonly RETURN_WINDOW_DAYS = 7;

  /**
   * Buyer-initiated cancellation. Restocks every line and, if money was
   * actually taken, refunds it to the wallet in the same transaction.
   *
   * Refunds to the wallet rather than the original payment method
   * because that is what the rest of this codebase already does
   * (`refundOrder`, admin refunds) — a card reversal through Razorpay is
   * a separate integration, not something to half-introduce here.
   */
  async cancelOrder(userId: string, orderId: string, reason?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Locked before it's read, not after: two concurrent cancel calls
      // for the same order (a double-tap before the button disables, or a
      // client retry) would otherwise both pass a plain read of
      // `order.status` under Postgres's default READ COMMITTED isolation
      // and each independently restock and refund. The loser here blocks
      // until the winner commits and then reads the already-`cancelled`
      // row below — the same lock-then-read-fresh shape
      // `PaymentsService.createOrder` and `ShippingService
      // .reconcileOrderStatus` already use for this exact class of race.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
      if (!order || order.userId !== userId) throw new NotFoundException('Order not found');

      if (order.status === 'cancelled') {
        // Idempotent — a double-tap isn't an error, and must not send a
        // second round of "your order was cancelled" messages.
        return { order: mapOrder(order), cancelledNow: false };
      }
      if (!OrdersService.CANCELLABLE.has(order.status)) {
        throw new ConflictException(
          order.status === 'delivered'
            ? 'This order has already been delivered — request a return instead'
            : 'This order is already being prepared and can no longer be cancelled',
        );
      }

      // Stock went down when the order was created, whether or not it was
      // ever paid for, so it comes back regardless of payment state.
      for (const item of order.items) {
        if (!item.sku) continue;
        await tx.weightOption.updateMany({
          where: { sku: item.sku },
          data: { stock: { increment: item.quantity } },
        });
      }

      // `pending_payment` means nothing was ever captured — there is
      // nothing to give back, and crediting a wallet here would mint
      // money out of an abandoned checkout.
      const wasPaid = order.status !== 'pending_payment';
      const refundable = wasPaid && Number(order.total) > 0;
      if (refundable) {
        const wallet = await this.walletService.getOrCreateWalletTx(tx, order.userId);
        await this.walletService.postLedgerEntryTx(tx, {
          walletId: wallet.id,
          direction: 'credit',
          category: 'refund',
          amount: Number(order.total),
          title: `Refund — cancelled order #${order.orderNumber}`,
          refType: 'order',
          refId: order.id,
        });

        /**
         * Take the cashback back too — **legacy orders only.**
         *
         * Order cashback stopped being credited on 2026-09-19
         * (`CASHBACK_RATE` is 0, so a new order snapshots
         * `cashbackEarned = 0` and this block is skipped). It stays because
         * an order placed before then, or one sitting in `pending_payment`
         * with a non-zero snapshot when that shipped, still holds the
         * credit it was promised — and unwinding it here is what keeps the
         * credit and the reversal symmetric.
         *
         * **Without this, cancelling such an order pays you.** Cashback was
         * credited the moment an order reached `placed`, and cancelling
         * refunded the full total while leaving that credit alone — so
         * place, cancel, keep the cashback, repeat. Measured in a browser:
         * a ₹1,029 order left the wallet ₹51 *up* on a completed
         * place-then-cancel cycle, and nothing bounds how many times that
         * runs. It also inflated `Wallet.lifetimeSaved`, a running total of
         * cashback earned — so the loop padded that figure too.
         *
         * Affordable by construction: this runs immediately after
         * crediting the full order total back, and cashback is a small
         * percentage of that same total — so the balance can never be
         * short at this point, whatever the buyer spent in between.
         */
        const cashback = Number(order.cashbackEarned);
        if (cashback > 0) {
          await this.walletService.postLedgerEntryTx(tx, {
            walletId: wallet.id,
            direction: 'debit',
            category: 'cashback',
            amount: cashback,
            title: `Cashback reversed — cancelled order #${order.orderNumber}`,
            refType: 'order',
            refId: order.id,
            // Negative, so `Wallet.lifetimeSaved` unwinds by exactly what
            // the placement added rather than double-counting the reversal.
            // (Not the loyalty tier: nothing writes `LoyaltyAccount`, and
            // this column is a running total of cashback earned, no more.)
            lifetimeSavedDelta: -cashback,
            // An accounting correction, not spending. Without this the
            // reversal counts as a debit and can trip an auto-top-up —
            // charging somebody's card because we took back a promotion.
            skipAutoTopupCheck: true,
          });
        }
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          refundReason: reason,
          refundRequestedAt: reason ? new Date() : undefined,
          refundStatus: refundable ? 'refunded' : order.refundStatus,
        },
        include: ORDER_INCLUDE,
      });
      return { order: mapOrder(updated), cancelledNow: true };
    });

    // Outside the transaction: a HomeKrafter may be halfway through
    // cooking this, and telling them is worth more than the message being
    // transactional with the refund.
    if (result.cancelledNow) {
      void this.orderNotifications.notifyBuyerOfStatus(orderId, 'cancelled');
      void this.orderNotifications.notifyHomeKraftersOfCancellation(orderId);
    }
    return result.order;
  }

  /**
   * Buyer-initiated return request. Records the claim and hands it to a
   * human — it does **not** move money. Whether a homemade jar of pickle
   * that "tasted off" earns a refund is a judgement call, and auto-
   * refunding it would make the platform's most abusable path also its
   * most frictionless one. An admin resolves it with the existing
   * `POST /admin/orders/order/:id/refund`.
   */
  async requestReturn(userId: string, orderId: string, reason: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
    if (!order || order.userId !== userId) throw new NotFoundException('Order not found');

    if (order.status !== 'delivered') {
      throw new ConflictException('Only a delivered order can be returned');
    }
    if (order.refundStatus !== 'none') {
      throw new ConflictException('A refund is already in progress for this order');
    }

    // Pre-M15 rows have no `deliveredAt`; `placedAt` is the only date
    // they carry, and it's the conservative choice (an older window).
    const deliveredAt = order.deliveredAt ?? order.placedAt;
    const windowMs = OrdersService.RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    if (Date.now() - deliveredAt.getTime() > windowMs) {
      throw new ConflictException(
        `Returns close ${OrdersService.RETURN_WINDOW_DAYS} days after an order — contact support if something's wrong`,
      );
    }

    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        refundStatus: 'requested',
        refundReason: reason,
        refundRequestedAt: new Date(),
      },
      include: ORDER_INCLUDE,
    });
    return mapOrder(updated);
  }

  /** Mirrors `CartService.getOrCreateCart` — `Cart.userId` is unique, so this can only ever touch the caller's own. */
  private async getOrCreateCartForUser(userId: string) {
    const existing = await this.prisma.cart.findUnique({ where: { userId } });
    if (existing) return existing;
    return this.prisma.cart.create({ data: { userId } });
  }

  /**
   * `client/lib/api/history.ts#getOrderHistory`'s unified shape — merges
   * marketplace `Order`s and `LaundryBooking`s into one list, newest
   * first, exactly mirroring the mock's own merge-then-sort. `SnackOrder`
   * is deliberately excluded (no `userId` FK — see
   * `order-history.util.ts`'s doc comment on `toLaundryHistoryEntry`).
   */
  async history(userId: string) {
    // Capped, not paged (M37): the account screen shows a scrolling list
    // and 100 per stream is far past what anyone scrolls; a pager here
    // would cost a UI nobody asked for. Documented in docs/API.md.
    const [orders, bookings] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId },
        include: ORDER_INCLUDE,
        orderBy: { placedAt: 'desc' },
        take: 100,
      }),
      this.laundryService.listBookingsForHistory(userId),
    ]);

    const orderEntries = orders.map((order) => toOrderHistoryEntry(order, mapOrder(order)));
    // Service names ride on the rows themselves since M37 (`BOOKING_INCLUDE`).
    const bookingEntries = bookings.map(toLaundryHistoryEntry);

    return [...orderEntries, ...bookingEntries].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }

  // -------------------------------------------------------------------
  // M8.2 — completes the M8.1 "pending-payment" seam: the wallet-pay path
  // for an order created with `paymentMethod: "wallet"`. (The Razorpay
  // path instead goes through `POST /payments/razorpay/order` + the
  // webhook — see `PaymentsService`, which calls `markPaidByRazorpayTx`
  // below on a verified `payment.captured`.)
  // -------------------------------------------------------------------

  /**
   * Debits the wallet for `order.total` (read fresh from the DB, never
   * from the client), credits `order.cashbackEarned` (the snapshot taken at
   * `create()` time — 0 for every order since 2026-09-19, so the credit
   * below only ever fires for a legacy order that was quoted one), and
   * transitions the order `pending_payment -> placed` — all inside one
   * transaction via
   * `IdempotencyService.run`, so a retry with the same `Idempotency-Key`
   * can never double-debit. Insufficient balance throws `402` (via
   * `WalletService.postLedgerEntryTx`) and the whole transaction —
   * including the idempotency claim — rolls back, leaving the order
   * exactly as it was (`pending_payment`, wallet untouched).
   */
  async payWithWallet(userId: string, orderId: string, idempotencyKey?: string) {
    return this.idempotency.run(userId, 'orders.payWithWallet', idempotencyKey, async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order || order.userId !== userId) throw new NotFoundException('Order not found');
      if (order.paymentMethod !== 'wallet') {
        throw new BadRequestException(
          `Order payment method is "${order.paymentMethod}", not "wallet" — pay via POST /payments/razorpay/order instead`,
        );
      }
      if (order.status !== 'pending_payment') {
        throw new ConflictException(`Order is not awaiting payment (status: ${orderStatusToFrontend(order.status)})`);
      }

      const wallet = await this.walletService.getOrCreateWalletTx(tx, userId);
      const total = Number(order.total);

      await this.walletService.postLedgerEntryTx(tx, {
        walletId: wallet.id,
        direction: 'debit',
        category: 'payment',
        amount: total,
        title: `Paid — Order #${order.orderNumber}`,
        refType: 'order',
        refId: order.id,
      });

      // Legacy orders only: new orders snapshot `cashbackEarned = 0`
      // (`CASHBACK_RATE`, pricing.util.ts), so this is skipped for them. It
      // stays for an order that was quoted a cashback before it was removed.
      const cashback = Number(order.cashbackEarned);
      if (cashback > 0) {
        await this.walletService.postLedgerEntryTx(tx, {
          walletId: wallet.id,
          direction: 'credit',
          category: 'cashback',
          amount: cashback,
          title: `Cashback — Order #${order.orderNumber}`,
          refType: 'order',
          refId: order.id,
          lifetimeSavedDelta: cashback,
        });
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: { status: 'placed' },
        include: ORDER_INCLUDE,
      });

      // Payment captured — the buyer's "we've got it" becomes a real
      // confirmation. Fired inside the transaction callback but never
      // awaited, so a failed message cannot roll back a captured payment.
      void this.orderNotifications.notifyBuyerOfStatus(orderId, 'placed');

      return mapOrder(updated);
    });
  }

  /**
   * Admin-gated (`@Roles('admin')` at the controller). Credits the order
   * owner's wallet for `order.total` (`category: "refund"`, read fresh
   * from the DB) and marks `refundStatus: "refunded"`. Idempotent both via
   * the optional `Idempotency-Key` and by short-circuiting to a no-op read
   * when the order is already refunded, so retrying a refund call never
   * double-credits even without a key.
   */
  async refundOrder(adminUserId: string, orderId: string, idempotencyKey?: string) {
    // Set only on the pass that actually moves money. A replay — whether
    // it short-circuits on `refundStatus === 'refunded'` below or never
    // runs the callback at all because `IdempotencyService` returned a
    // stored response — leaves this null, so a retried click cannot write
    // a second audit row claiming a second refund.
    let performed: { userId: string; orderNumber: string; amount: number } | null = null;

    const result = await this.idempotency.run(adminUserId, 'orders.refund', idempotencyKey, async (tx) => {
      // Locked before it's read — the `refundStatus === 'refunded'` guard
      // below is a plain check-then-act, and under Postgres's default READ
      // COMMITTED isolation two concurrent refund calls (a retried request,
      // or two different idempotency keys) can both read `refundStatus:
      // 'none'` and both credit the wallet. Same shape as `cancelOrder`'s
      // lock above and `PaymentsService.createOrder`'s: the loser blocks
      // until the winner commits, then reads the already-`refunded` row.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('Order not found');

      if (order.refundStatus === 'refunded') {
        const current = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
        return mapOrder(current);
      }
      if (order.status === 'pending_payment') {
        throw new ConflictException('Cannot refund an order that was never paid');
      }

      const wallet = await this.walletService.getOrCreateWalletTx(tx, order.userId);
      const amount = Number(order.total);

      await this.walletService.postLedgerEntryTx(tx, {
        walletId: wallet.id,
        direction: 'credit',
        category: 'refund',
        amount,
        title: `Refund — Order #${order.orderNumber}`,
        refType: 'order',
        refId: order.id,
      });

      /**
       * Take the cashback back too — `cancelOrder`'s exact reasoning,
       * one path over, and **legacy orders only** for the same reason
       * (new orders snapshot `cashbackEarned = 0`). Cashback was credited
       * at `placed`, so refunding the full total while leaving that credit
       * alone pays out on an order that is being taken back: request a
       * return, get the refund *and* keep the cashback, repeatably. This
       * is the path every post-delivery return actually resolves through
       * (`POST /admin/orders/order/:id/refund`), so it stays live for
       * every order placed before the removal.
       */
      const cashback = Number(order.cashbackEarned);
      if (cashback > 0) {
        await this.walletService.postLedgerEntryTx(tx, {
          walletId: wallet.id,
          direction: 'debit',
          category: 'cashback',
          amount: cashback,
          title: `Cashback reversed — refunded order #${order.orderNumber}`,
          refType: 'order',
          refId: order.id,
          lifetimeSavedDelta: -cashback,
          skipAutoTopupCheck: true,
        });
      }

      const updated = await tx.order.update({
        where: { id: orderId },
        data: { refundStatus: 'refunded' },
        include: ORDER_INCLUDE,
      });
      performed = { userId: order.userId, orderNumber: order.orderNumber, amount };
      return mapOrder(updated);
    });

    // After the transaction, never inside it — a rolled-back refund must
    // not leave an audit row saying it happened. Same contract as every
    // `AdminAuditLogService.log()` call in `server/src/admin/**`.
    //
    // This endpoint is `@Roles('admin')` and had been writing no audit row
    // at all, because `OrdersModule` could not reach the writer without a
    // module cycle. Its twin, `POST /admin/orders/:type/:id/refund`, has
    // always been audited — so the same privileged action was accountable
    // or not depending only on which URL was used.
    if (performed) {
      const { userId, orderNumber, amount } = performed;
      await this.auditLog.log({
        actorId: adminUserId,
        action: 'order.refund',
        targetType: 'order',
        targetId: orderId,
        metadata: { orderNumber, amount, refundedToUserId: userId, via: 'orders.refund' },
      });

      // `void`, like every other notify call on a money path: a refund
      // that has already been posted to the ledger must not be undone
      // because a message failed to send (M18's rule).
      //
      // This endpoint told the buyer nothing until M39, while the
      // admin-issued wallet refund did — so whether a refunded customer
      // heard about it depended only on which admin screen was used.
      void this.orderNotifications.notifyBuyerOfRefund(orderId, amount);
    }

    return result;
  }

  /**
   * Tx-scoped — called only from `PaymentsService.handleWebhook` (inside
   * its own transaction, after HMAC verification + webhook-event dedup),
   * never from a controller directly. Transitions `pending_payment ->
   * placed` and credits the order's cashback snapshot (0 for every order
   * created since 2026-09-19, so only a legacy order still gets a credit);
   * a no-op if the order was already transitioned (defensive idempotency
   * for a redelivered/duplicate webhook that somehow got past the
   * `WebhookEvent` dedup check).
   */
  async markPaidByRazorpayTx(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || order.status !== 'pending_payment') return;

    await tx.order.update({ where: { id: orderId }, data: { status: 'placed' } });

    // Same as the wallet path: the webhook is where a card order actually
    // becomes confirmed, so it is where the buyer hears so.
    void this.orderNotifications.notifyBuyerOfStatus(orderId, 'placed');

    // Legacy orders only, as in `payWithWallet`: a new order's snapshot is 0.
    const cashback = Number(order.cashbackEarned);
    if (cashback > 0) {
      const wallet = await this.walletService.getOrCreateWalletTx(tx, order.userId);
      await this.walletService.postLedgerEntryTx(tx, {
        walletId: wallet.id,
        direction: 'credit',
        category: 'cashback',
        amount: cashback,
        title: `Cashback — Order #${order.orderNumber}`,
        refType: 'order',
        refId: order.id,
        lifetimeSavedDelta: cashback,
      });
    }
  }

  /**
   * One `nextval`. Not a count.
   *
   * **What this replaced, and why it was worse than slow (M41).** This
   * ran `tx.order.count()` — no predicate, so a full scan — up to five
   * times, inside the order-create transaction, *after* the
   * stock-decrement loop above had already taken row locks on
   * `WeightOption`. Every checkout therefore paid a scan that grows with
   * every order ever placed, while holding locks that serialise
   * concurrent checkouts of the same product behind it.
   *
   * And it was racy. Two concurrent transactions both read count `N` and
   * both build `HK{2100+N}`; the `findUnique` collision check ran inside
   * the transaction and could not see the other's uncommitted row, so one
   * of them hit the unique constraint on `Order.orderNumber`. Under load
   * that is a 500 at checkout — on the one path where failing costs
   * money.
   *
   * `nextval` is O(1) and concurrency-safe, and deliberately does not
   * roll back: a rolled-back order leaves a gap rather than handing its
   * number to the next buyer. Gaps are fine; collisions are not. The
   * sequence is seeded above the highest existing `HK####` in
   * `20260822120000_m41_order_number_sequence`.
   */
  private async generateOrderNumber(tx: Prisma.TransactionClient): Promise<string> {
    const rows = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('order_number_seq') AS n`;
    return `HK${rows[0].n}`;
  }
}
