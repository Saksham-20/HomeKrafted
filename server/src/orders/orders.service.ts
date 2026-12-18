import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DeliveryJobStatus, OrderDeliveryMode, OrderStatus, PaymentMethod, Prisma, PrismaClient } from '@prisma/client';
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
import { isPurchasable } from '../catalog/moderation';
import { JOB_WITH_RELATIONS_INCLUDE } from '../rider/rider-jobs.types';
import { mapDeliveryForBuyer } from '../rider/rider-jobs.mapper';
import { assertSingleMakerCart } from '../cart/one-maker-cart';
import { notAbandonedWhere } from '../common/orders/order-money';
import { PaymentInFlightService } from '../payments/payment-in-flight.service';
import { restockOrderLines, restoreOrderLinesToCart } from './order-lines';
import {
  CAMPUS_DROP_MAX_LENGTH,
  ISB_ADDRESS_LABEL,
  ISB_CAMPUS_ADDRESS,
  campusAwareShippingFee,
  deliveryModeFromWire,
  isCampusDelivery,
} from '../common/delivery/isb-campus';
import { isOnBreak, shopOnBreak } from '../common/shop-break';
import { planDelivery } from '../common/delivery/slots';

// Each line's product kind rides along so `mapOrder` can say food or gifts (2026-12-18).
const ORDER_INCLUDE = {
  items: { include: { product: { select: { kind: true } } } },
  shipments: true,
} satisfies Prisma.OrderInclude;

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * What `PaymentsService.settleCapture` is told when a captured Razorpay
 * payment reaches an order (`markPaidByRazorpayTx`).
 *
 * - `placed` — the ordinary case: the order was waiting for this payment.
 * - `late_capture` — the order had been cancelled before the payment
 *   landed (a UPI approval that arrives after the buyer closed the
 *   sheet). Nothing was placed; the money was credited to the buyer's
 *   wallet instead, and the caller owes them a message once the
 *   transaction commits.
 * - `not_pending` — the order is in some other state and nothing was
 *   applied. Logged, never thrown: a webhook must not 500-loop.
 */
export type RazorpayPaidOutcome =
  | { kind: 'placed' }
  | { kind: 'late_capture'; orderId: string; amount: number }
  | { kind: 'not_pending' };

/** The `POST /orders/:id/return-to-cart` response. */
export interface ReturnToCartResult {
  orderId: string;
  orderNumber: string;
  restored: { name: string; quantity: number }[];
  skipped: { name: string; reason: string }[];
}

export const ORDER_NOT_PENDING = 'ORDER_NOT_PENDING';
export const RETURN_TO_CART_UNSUPPORTED = 'RETURN_TO_CART_UNSUPPORTED';
export const ORDER_ITEMS_UNAVAILABLE = 'ORDER_ITEMS_UNAVAILABLE';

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
    private readonly paymentInFlight: PaymentInFlightService,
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

    const cartItems: RawCartItem[] = await this.prisma.cartItem.findMany({ where: { cartId: cart.id } });
    if (cartItems.length === 0) throw new BadRequestException('Cart is empty');
    // "Gift wrap this order" wraps every line, so it is priced on every line
    // (`resolveCartLine`); a line already wrapped in the cart stays wrapped.
    const rawItems: RawCartItem[] = cartItems.map((item) => ({
      ...item,
      giftWrap: item.giftWrap || dto.giftWrap === true,
    }));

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
    const platformSettings = await this.settings.get();
    const resolvedLines = await resolveCartLines(this.prisma, rawItems, rate, {
      giftWrapFee: platformSettings.giftWrapFee,
    });

    // A shop that is taking a break takes no orders, even from a basket
    // filled before the break began (`common/shop-break.ts`).
    const productIds = [...new Set(rawItems.map((item) => item.productId).filter((id): id is string => !!id))];
    if (productIds.length > 0) {
      const now = new Date();
      const makers = await this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { vendor: { select: { name: true, onBreakUntil: true } } },
      });
      const away = makers.find(({ vendor }) => isOnBreak(vendor, now));
      if (away) throw shopOnBreak(away.vendor.name, away.vendor.onBreakUntil!);
    }

    // A basket filled before food was switched to "coming soon" must not
    // check out through the back door (`common/food-orders.ts`).
    if (resolvedLines.some((line) => line.kind === 'food') && !platformSettings.foodOrdersOpen) {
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
    const platform = platformSettings;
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
                giftWrap: resolved.giftWrap,
                personalisation: resolved.personalisation,
                giftWrapFee: resolved.unitGiftWrapFee > 0 ? resolved.unitGiftWrapFee : undefined,
                personalisationFee: resolved.unitPersonalisationFee > 0 ? resolved.unitPersonalisationFee : undefined,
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

      // Fired inside the callback but never awaited: a placed order must
      // not roll back because a message failed to send. Inside rather than
      // after, so a *replayed* key returns the stored result without
      // messaging anyone a second time.
      //
      // The HomeKrafter hears now only for cash on delivery, which is as
      // placed as it gets. A card or wallet order is unpaid here, and a
      // maker told "start packing" before the money lands packs orders the
      // buyer then abandons (owner, 2026-11-22) — those are announced where
      // the payment is captured (`payWithWallet`, `markPaidByRazorpayTx`).
      if (order.paymentMethod === 'cod') {
        void this.orderNotifications.notifyHomeKraftersOfNewOrder(order.id);
      }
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
    // An order the buyer took back into their basket before paying
    // (`Order.abandonedAt`) is not an order they have. `GET /orders/:id`
    // still resolves it, so a shared link never 404s.
    const where = { userId, ...notAbandonedWhere };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { placedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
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
    const foodOrdersOpen = (await this.settings.get()).foodOrdersOpen;

    // The per-line rules live in `order-lines.ts`, shared with
    // `returnToCart` — see there for the skip reasons and why each exists.
    const { added, skipped } = await restoreOrderLinesToCart(this.prisma, cart.id, order.items, { foodOrdersOpen });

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
        return { order: mapOrder(order), cancelledNow: false, makerWasTold: false };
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
      await restockOrderLines(tx, order.items);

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
      // A maker hears of an order at payment, or at checkout for COD (see
      // `create`) — an unpaid card order they never heard of gets no
      // "stop work" message either.
      const makerWasTold = wasPaid || order.paymentMethod === 'cod';
      return { order: mapOrder(updated), cancelledNow: true, makerWasTold };
    });

    // Outside the transaction: a HomeKrafter may be halfway through
    // cooking this, and telling them is worth more than the message being
    // transactional with the refund.
    if (result.cancelledNow) {
      void this.orderNotifications.notifyBuyerOfStatus(orderId, 'cancelled');
      if (result.makerWasTold) void this.orderNotifications.notifyHomeKraftersOfCancellation(orderId);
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

  // -------------------------------------------------------------------
  // Taking an unpaid order back (2026-09-19)
  //
  // Every order is written at `pending_payment` before it is paid and the
  // cart is emptied in the same transaction, so a buyer who closes the
  // payment sheet has an order and no basket. They can finish paying
  // (`CompletePaymentPanel`) — or, here, change their mind and get the
  // basket back.
  // -------------------------------------------------------------------

  /**
   * Cancel an unpaid order and put its lines back in the buyer's basket,
   * atomically. `POST /orders/:id/return-to-cart`.
   *
   * **Why this is not `cancelOrder` followed by `reorder`.** Two
   * transactions with a gap: a crash between them leaves a cancelled order
   * and an empty basket. And `reorder` is lossy — no gift wrap, no
   * address, no hampers — where "I have not paid yet, put my basket back"
   * means the basket as it was.
   *
   * **What makes it safe, in order:**
   * - It refuses an order that is not `pending_payment` (`ORDER_NOT_PENDING`)
   *   so a paid order can never be touched, and one paid on delivery
   *   (`RETURN_TO_CART_UNSUPPORTED`): a COD order legitimately sits at
   *   `pending_payment` for ever, and abandoning it would cancel an order
   *   that is meant to be delivered.
   * - Before anything is written it asks Razorpay whether a payment on
   *   this order is `authorized`, `captured` or a recent attempt still
   *   `created` (an unapproved UPI collect request), and refuses
   *   (`PAYMENT_IN_FLIGHT`) if so — **or if it cannot tell**
   *   (`PaymentInFlightService`).
   * - The order row is locked, and the status re-checked inside the lock,
   *   so a concurrent wallet payment or Razorpay webhook serialises with
   *   this: exactly one of "paid" and "taken back" wins, never both. The
   *   webhook that loses is a late capture, and its money is credited to
   *   the wallet (`markPaidByRazorpayTx`).
   * - It stamps `abandonedAt`, which is what tells the trust score, the
   *   dashboards and the buyer's order list that this was never an order
   *   (`common/orders/order-money.ts`), unlike a cancellation somebody
   *   caused.
   *
   * Stock comes back exactly as `cancelOrder` puts it back
   * (`restockOrderLines`); the open Razorpay orders are marked `failed`,
   * which is not what stops a late payment (the order's own status does)
   * but is what makes it recognisable in the table afterwards. The kitchen
   * — told "new order" when this was created — is sent the same "stop
   * work" message a cancellation sends; the buyer, who just asked for this,
   * is sent nothing.
   *
   * Skipped lines are reported, never thrown: an item the maker paused,
   * food while food is closed, a different maker already in the basket, or
   * stock that went in the meantime comes back as `{ name, reason }`.
   * **After a restore the client must mint a new `Idempotency-Key` for its
   * next `POST /orders`** — the old one replays the stored, now-cancelled
   * order.
   */
  async returnToCart(userId: string, orderId: string, idempotencyKey?: string): Promise<ReturnToCartResult> {
    // Before any check: the first call cancelled the order, so a retry would
    // otherwise meet `ORDER_NOT_PENDING` for a request that had succeeded.
    if (idempotencyKey) {
      const replayed = await this.idempotency.replay<ReturnToCartResult>(userId, 'orders.returnToCart', idempotencyKey);
      if (replayed) return replayed;
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true, status: true, paymentMethod: true },
    });
    if (!order || order.userId !== userId) throw new NotFoundException('Order not found');
    OrdersService.assertReturnableToCart(order);

    // Outside the transaction, deliberately: it is an HTTP call to Razorpay
    // and a row lock must not be held across one.
    await this.paymentInFlight.assertNoPaymentInFlight(orderId);

    // Read once, so two lines cannot straddle the switch flipping.
    const foodOrdersOpen = (await this.settings.get()).foodOrdersOpen;

    const result = await this.idempotency.run(userId, 'orders.returnToCart', idempotencyKey, async (tx) => {
      // Locked, then re-read and re-checked: the read above was unlocked, so
      // a payment or a cancel may have committed since.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const locked = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!locked || locked.userId !== userId) throw new NotFoundException('Order not found');
      OrdersService.assertReturnableToCart(locked);

      await restockOrderLines(tx, locked.items);
      await tx.razorpayOrder.updateMany({ where: { orderId, status: 'created' }, data: { status: 'failed' } });

      const now = new Date();
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'cancelled', cancelledAt: now, abandonedAt: now },
      });

      // `upsert` so a buyer who has never had a basket is not a 500 (and two
      // first-time callers do not collide on `Cart.userId`), then the same
      // lock `CartService.addItem` takes so a concurrent add cannot slip a
      // second maker in between the maker check and the insert.
      const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
      await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${cart.id} FOR UPDATE`;

      const { added, skipped } = await restoreOrderLinesToCart(tx, cart.id, locked.items, {
        foodOrdersOpen,
        faithful: {
          userId,
          // A gift to a recipient and a campus drop both overwrote every
          // line's address at creation; the row holds *that* address, not
          // one the buyer chose for the line.
          keepLineAddress: !locked.giftRecipientAddressId && !isCampusDelivery(locked.deliveryMode),
        },
      });
      if (added.length > 0) {
        await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: now } });
      }

      return { orderId, orderNumber: locked.orderNumber, restored: added, skipped };
    });

    // Nobody is messaged. The buyer just asked for this, and the maker was
    // never told of the order: only an unpaid, non-COD order can come back
    // to the basket, and those reach the maker at payment, not checkout.

    return result;
  }

  private static assertReturnableToCart(order: { status: OrderStatus; paymentMethod: PaymentMethod }): void {
    if (order.status !== 'pending_payment') {
      throw new ConflictException({
        code: ORDER_NOT_PENDING,
        message:
          order.status === 'cancelled'
            ? 'This order has already been cancelled, so it cannot be taken back to your basket.'
            : order.status === 'returned'
              ? 'This order has already been returned, so it cannot be taken back to your basket.'
              : `This order has already been paid for (it is ${orderStatusToFrontend(order.status)}), so it cannot be taken back to your basket.`,
      });
    }
    if (order.paymentMethod === 'cod') {
      throw new BadRequestException({
        code: RETURN_TO_CART_UNSUPPORTED,
        message:
          'A pay-on-delivery order is already placed and waiting for delivery. Cancel it from your orders if you no longer want it.',
      });
    }
  }

  /**
   * Refuses to take payment for an unpaid order whose lines can no longer
   * be sold — a listing the maker paused or an admin took down since the
   * order was written, or food while food is closed.
   *
   * An order holds stock but never held the *listing's* availability, so
   * without this a buyer could pay, days later, for something the maker
   * had stopped making. Called before a new Razorpay order is minted and
   * before a wallet debit, and **not** when an open Razorpay order already
   * exists: that buyer is mid-payment and the money is about to move
   * regardless of what we say now. Never called from the capture path,
   * which must apply what has already been paid.
   */
  async assertOrderStillBuyable(orderId: string, db: Db = this.prisma): Promise<void> {
    const lines = await db.orderItem.findMany({
      where: { orderId },
      select: {
        name: true,
        product: { select: { kind: true, moderationStatus: true, isAvailable: true } },
        hamper: {
          select: {
            items: { select: { product: { select: { kind: true, moderationStatus: true, isAvailable: true } } } },
          },
        },
      },
    });
    const foodOrdersOpen = (await this.settings.get()).foodOrdersOpen;

    const unavailable: string[] = [];
    let foodClosed = false;
    for (const line of lines) {
      const products = line.product ? [line.product] : (line.hamper?.items.map((i) => i.product) ?? []);
      if (products.some((p) => !isPurchasable(p.moderationStatus) || !p.isAvailable)) {
        unavailable.push(line.name);
      } else if (products.some((p) => p.kind === 'food') && !foodOrdersOpen) {
        foodClosed = true;
      }
    }

    if (unavailable.length > 0) {
      throw new ConflictException({
        code: ORDER_ITEMS_UNAVAILABLE,
        message: `${unavailable.join(', ')} ${unavailable.length === 1 ? 'is' : 'are'} no longer available from the HomeKrafter, so this order cannot be paid for. Take it back to your basket to change it, or cancel it.`,
      });
    }
    if (foodClosed) throw foodComingSoon();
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
        // Same exclusion as `list` — an abandoned order is not history.
        where: { userId, ...notAbandonedWhere },
        // Each line's product kind, so a row can say gifts or food (2026-12-18).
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
      // Locked before it is read, and the status re-checked inside the lock
      // (2026-09-19). This used to be a plain read followed by an
      // unconditional `update`, so a cancel — or a return to the basket —
      // committing between the two let this transaction debit the wallet
      // and write `placed` **over `cancelled`**: a paid order whose stock
      // had already been put back and whose items were already in
      // somebody's basket again. Two calls with different (or no)
      // idempotency keys could also both pass the read and both debit.
      // Same lock-then-read-fresh shape as `cancelOrder`; the loser blocks
      // until the winner commits and then reads the settled row.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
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
      // A stale pending order — created before the kitchen paused the item,
      // or before food was closed — is not something to take money for.
      await this.assertOrderStillBuyable(orderId, tx);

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

      // A compare-and-set, not a bare `update`: the debit above is only
      // right if this is still the pending order it was taken for. The lock
      // makes a miss unreachable today; if it ever happens the throw rolls
      // the debit back rather than leaving money taken for nothing.
      const flipped = await tx.order.updateMany({
        where: { id: orderId, status: 'pending_payment' },
        data: { status: 'placed' },
      });
      if (flipped.count !== 1) {
        throw new ConflictException('This order changed while it was being paid for. Nothing was charged.');
      }
      const updated = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });

      // Payment captured — the buyer's "we've got it" becomes a real
      // confirmation. Fired inside the transaction callback but never
      // awaited, so a failed message cannot roll back a captured payment.
      void this.orderNotifications.notifyBuyerOfStatus(orderId, 'placed');
      // The maker's first word of this order — itemised, so they can start.
      void this.orderNotifications.notifyHomeKraftersOfNewOrder(orderId);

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
      // Taken back into the basket before paying: cancelled, but never paid,
      // so there is nothing to give back. If a payment did land afterwards it
      // was credited to the wallet at capture (`markPaidByRazorpayTx`) and
      // `refundStatus` is already `refunded` — the short-circuit above.
      if (order.abandonedAt) {
        throw new ConflictException(
          'This order was never paid — the buyer took it back into their basket before paying, so there is nothing to refund',
        );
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
   * Tx-scoped — called only from `PaymentsService.settleCapture` (inside
   * its own transaction, after HMAC verification + webhook-event dedup),
   * never from a controller directly. Transitions `pending_payment ->
   * placed` and credits the order's cashback snapshot (0 for every order
   * created since 2026-09-19, so only a legacy order still gets a credit).
   *
   * **Locked, and a compare-and-set (2026-09-19).** This read the order
   * unlocked and wrote `placed` unconditionally, so a cancel committing
   * between the two — the buyer taking an order back into their basket,
   * say — was overwritten: a paid, placed order whose stock had already
   * been put back and whose items were already in a basket again. The row
   * is now locked (`cancelOrder`'s lock, so the two serialise) and the
   * status re-checked inside it; the flip only applies to a row still at
   * `pending_payment`.
   *
   * **A capture that arrives after the order was cancelled is not lost.**
   * It used to return silently — the webhook acknowledged, the Razorpay
   * order was marked captured, and the buyer's money sat with Razorpay
   * against an order that no longer existed, while `verifyCheckout` told
   * them it had worked. Now the amount is credited to their wallet through
   * the ledger (`category: 'refund'`, the same as a cancellation refund)
   * and `refundStatus` set to `refunded`, exactly as `cancelOrder` records
   * a refund, and a warn line names the order and amount so an operator
   * can see it happened. Never thrown: the webhook must answer 200 or
   * Razorpay retries it for days.
   *
   * "Never paid" is `cancelled` with `refundStatus: 'none'`: a paid order
   * that was cancelled has already been refunded by `cancelOrder`, which
   * sets `refunded` in the same transaction. Any other state (an order
   * that is already `placed` receiving a second capture, say) is logged
   * and left alone — crediting there would be a guess about which of two
   * payments is the extra one.
   *
   * Idempotent because its caller is: `settleCapture` claims a
   * `WebhookEvent` per payment id and skips an already-`captured` Razorpay
   * order, so a verify + webhook pair credits the wallet once.
   */
  async markPaidByRazorpayTx(
    tx: Prisma.TransactionClient,
    orderId: string,
    captured?: { amount: number },
  ): Promise<RazorpayPaidOutcome> {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) {
      this.logger.warn(`Razorpay capture for order ${orderId} arrived but the order does not exist; nothing applied`);
      return { kind: 'not_pending' };
    }

    if (order.status === 'pending_payment') {
      const flipped = await tx.order.updateMany({
        where: { id: orderId, status: 'pending_payment' },
        data: { status: 'placed' },
      });
      if (flipped.count === 1) {
        // Same as the wallet path: the webhook is where a card order
        // actually becomes confirmed, so it is where the buyer hears so.
        void this.orderNotifications.notifyBuyerOfStatus(orderId, 'placed');
        // The maker's first word of this order — itemised, so they can start.
        void this.orderNotifications.notifyHomeKraftersOfNewOrder(orderId);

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
        return { kind: 'placed' };
      }
    }

    if (order.status === 'cancelled' && order.refundStatus === 'none') {
      const amount = captured?.amount ?? Number(order.total);
      const wallet = await this.walletService.getOrCreateWalletTx(tx, order.userId);
      await this.walletService.postLedgerEntryTx(tx, {
        walletId: wallet.id,
        direction: 'credit',
        category: 'refund',
        amount,
        title: `Refund — payment received after order #${order.orderNumber} was cancelled`,
        refType: 'order',
        refId: order.id,
      });
      await tx.order.update({ where: { id: orderId }, data: { refundStatus: 'refunded' } });
      this.logger.warn(
        `Late capture: order ${orderId} (#${order.orderNumber}) was cancelled before its payment landed; credited ₹${amount.toFixed(2)} to the buyer's wallet`,
      );
      return { kind: 'late_capture', orderId, amount };
    }

    this.logger.warn(
      `Razorpay capture for order ${orderId} (#${order.orderNumber}) arrived while the order was "${order.status}" (refund: ${order.refundStatus}); nothing applied`,
    );
    return { kind: 'not_pending' };
  }

  /**
   * Tell the buyer their late payment is in their wallet. Called by
   * `PaymentsService.settleCapture` **after** its transaction commits —
   * a message that says "it is back in your wallet" must not go out for a
   * credit that then rolled back.
   */
  notifyLateCaptureCredited(orderId: string, amount: number): void {
    void this.orderNotifications.notifyBuyerOfRefund(orderId, amount);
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
