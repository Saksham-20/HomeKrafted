import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, Prisma, ProductKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppConfig } from '../config/configuration';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { buyerOrderMessage, makerOrderMessage } from './order-status-copy';
import { isCampusDelivery } from '../common/delivery/isb-campus';

/**
 * Everything the platform says to a human about an order (M18).
 *
 * Split into its own service because three modules move an order between
 * statuses — the buyer places it (`OrdersService`), the HomeKrafter
 * advances it (`SellerOrdersService`), an admin can override it
 * (`AdminOrdersService`) — and before this every one of them was a
 * different amount of silence. A buyer heard nothing after checkout, and a
 * HomeKrafter got an in-app row they would only see if they happened to
 * open the portal.
 *
 * **Delivery, not just an inbox row.** These call
 * `NotificationsDeliveryService.deliver`, which fans out to whatever
 * channels the recipient has on for the category — WhatsApp among them as
 * of M18. `NotificationsService.notify` (inbox only) is still right for
 * things nobody needs to be interrupted for; an order is not one of them.
 *
 * **Nothing here may throw into a caller.** Every method swallows and
 * logs. An order that was paid for must not roll back, and a status a
 * HomeKrafter already advanced must not un-advance, because a message
 * failed to send. Callers use `void this.orderNotifications.x(...)` for
 * the same reason.
 */
/** What a buyer is told the courier is called. The enum value is ours; the name is theirs. */
const CARRIER_LABEL: Record<string, string> = { shadowfax: 'Shadowfax' };

/**
 * Resolves the HomeKrafter behind one `OrderItem`, product line or hamper
 * line alike.
 *
 * A hamper line carries `hamperId` and a NULL `productId` (the same
 * product-or-hamper XOR `resolve-cart-line.ts` resolves for pricing), so
 * `item.product` is always null for one. Reading only `item.product?.
 * vendor?.seller` skipped every hamper line's maker silently — the
 * seller-grouping loops below just saw `undefined` and moved on, so a
 * HomeKrafter whose order came in through a hamper was never told it had
 * arrived or that it was cancelled. A hamper is forced single-maker
 * before it can ever reach a cart (`CartService.addHamperItem`), so its
 * first item's maker is every item's maker.
 */
/** What `buyerFallbackPhone` needs from an order. */
const BUYER_CONTACT_SELECT = { giftIsGift: true, shippingAddressIds: true } as const;

// `profile.pickupPhone` is the fallback number for a HomeKrafter whose account has no phone (approved onto an email account).
const MAKER_VENDOR_INCLUDE = { include: { seller: true, profile: { select: { pickupPhone: true } } } } as const;

const ORDER_ITEM_MAKER_INCLUDE = {
  product: { include: { vendor: MAKER_VENDOR_INCLUDE } },
  hamper: {
    include: {
      items: { take: 1, include: { product: { include: { vendor: MAKER_VENDOR_INCLUDE } } } },
    },
  },
} satisfies Prisma.OrderItemInclude;

type OrderItemWithMaker = Prisma.OrderItemGetPayload<{ include: typeof ORDER_ITEM_MAKER_INCLUDE }>;

function makerVendorFor(item: OrderItemWithMaker) {
  return item.product?.vendor ?? item.hamper?.items[0]?.product?.vendor;
}

function makerSellerFor(item: OrderItemWithMaker) {
  return makerVendorFor(item)?.seller;
}

/** Each HomeKrafter in an order (by user id) with their pickup phone as the fallback number. */
function makersOf(items: OrderItemWithMaker[], exceptVendorId?: string): Map<string, string | undefined> {
  const makers = new Map<string, string | undefined>();
  for (const item of items) {
    const vendor = makerVendorFor(item);
    if (vendor?.seller && (!exceptVendorId || vendor.id !== exceptVendorId) && !makers.has(vendor.seller.userId)) makers.set(vendor.seller.userId, vendor.profile?.pickupPhone ?? undefined);
  }
  return makers;
}

/** `food` when every line is food, `craft` when every line is craft or a hamper; otherwise unknown (plain copy). */
export function orderKind(items: { hamperId: string | null; product: { kind: ProductKind } | null }[]): 'food' | 'craft' | undefined {
  if (items.length === 0) return undefined;
  if (items.every((i) => !i.hamperId && i.product?.kind === 'food')) return 'food';
  if (items.every((i) => i.hamperId || i.product?.kind === 'craft')) return 'craft';
  return undefined;
}

@Injectable()
export class OrderNotificationsService {
  private readonly logger = new Logger(OrderNotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: NotificationsDeliveryService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /**
   * Tell the buyer their parcel has a rider and a waybill
   * (2026-09-04).
   *
   * Distinct from the status message, and both are owed. "Your order is
   * on the way" answers *when*; this answers *how to find it* — the
   * carrier's name, the waybill number and, when the carrier has given
   * us one, its own tracking page. Before this, the AWB existed on the
   * `Consignment` from the moment of booking and reached the buyer on no
   * channel at all: the one identifier a courier's support line asks for
   * was ours and not theirs.
   *
   * Sent when the parcel is **booked**, not when it moves, because that
   * is when the number starts existing and when somebody waiting at home
   * can act on it.
   */
  async notifyBuyerOfDespatch(consignmentId: string): Promise<void> {
    try {
      const consignment = await this.prisma.consignment.findUnique({
        where: { id: consignmentId },
        select: {
          id: true,
          awbNumber: true,
          provider: true,
          trackingUrl: true,
          order: { select: { id: true, userId: true, orderNumber: true, ...BUYER_CONTACT_SELECT } },
        },
      });
      // No waybill means the booking failed and an operator is dealing
      // with it (`/admin/shipping`). Telling a buyer about a parcel that
      // does not exist yet is worse than saying nothing.
      if (!consignment?.awbNumber || !consignment.order) return;

      // `provider` is the enum we book through ("shadowfax"); the buyer
      // reads a name, not an identifier.
      const carrier = CARRIER_LABEL[consignment.provider] ?? 'Our courier partner';
      await this.delivery.deliver({
        userId: consignment.order.userId,
        fallbackPhone: await this.buyerFallbackPhone(consignment.order),
        category: 'order',
        // "A parcel", not "your order". A courier carries the gift half of
        // this platform and never the food half (`courier-eligibility.ts`),
        // so a basket holding a candle and a curry has one parcel on a
        // rider and one dish the kitchen still brings over itself.
        // "Order 1234 has a rider" would tell that buyer their dinner was
        // with a courier.
        title: `Order ${consignment.order.orderNumber}: a gift parcel is on its way`,
        body:
          `${carrier} is collecting it from the maker. Waybill ${consignment.awbNumber} — ` +
          `quote that number if you need to ask the courier about it. ` +
          `${consignment.trackingUrl ?? this.trackLink()}`,
        refType: 'order',
        refId: consignment.order.id,
      });
    } catch (err) {
      this.logger.warn(`Could not notify buyer of despatch ${consignmentId}: ${String(err)}`);
    }
  }

  /**
   * Tell the buyer their order reached a new status.
   *
   * Called from every path that writes `Order.status`. A transition that
   * forgets this is silent, and silence after paying is the single most
   * common support message on any marketplace.
   */
  async notifyBuyerOfStatus(orderId: string, status: OrderStatus): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          userId: true,
          orderNumber: true,
          // A campus order's "packed" says something different: nobody is
          // coming with a van, we are walking it over, and the pickup spot
          // follows (2026-09-17).
          deliveryMode: true,
          pickupSpot: true,
          giftRecipientName: true,
          items: { select: { hamperId: true, product: { select: { kind: true } } } },
          ...BUYER_CONTACT_SELECT,
        },
      });
      if (!order) return;

      const message = buyerOrderMessage(status, order.orderNumber, {
        campus: isCampusDelivery(order.deliveryMode),
        pickupSpot: order.pickupSpot,
        kind: orderKind(order.items),
        giftRecipientName: order.giftIsGift ? order.giftRecipientName : null,
      });
      if (!message) return;

      await this.delivery.deliver({
        userId: order.userId,
        fallbackPhone: await this.buyerFallbackPhone(order),
        category: 'order',
        title: message.title,
        body: `${message.body} ${this.trackLink()}`,
        refType: 'order',
        refId: order.id,
      });
    } catch (err) {
      this.logger.warn(`Could not notify buyer of order ${orderId} (${status}): ${String(err)}`);
    }
  }

  /**
   * Tell the buyer their money came back.
   *
   * **This was silent until M39.** `OrdersService.refundOrder` credited
   * the wallet, set `refundStatus: 'refunded'` and told nobody — while
   * the admin-issued wallet refund (`AdminWalletService`) did notify. So
   * whether a refunded customer heard about it depended on which screen
   * the admin happened to use, and the one that skipped the message is
   * the one wired to the order.
   *
   * The amount is named because "your refund has been processed" is the
   * message that generates the follow-up question. Where the money went
   * is named too: it is a wallet credit, not a reversal to the card, and
   * a buyer who expects their card statement to change will otherwise
   * wait for something that is never coming.
   *
   * Craft-safe, per the `lib/kitchen-copy.ts` rule — one pipeline
   * carries pickles and candles, so nothing here refers to cooking.
   */
  /**
   * "Collect it from Gate 1 reception" — the message checkout promised
   * (2026-09-17, owner).
   *
   * Checkout tells an ISB buyer we will message the pickup spot once the
   * maker has packed their order, and an admin names it on the order
   * (`AdminOrdersService.setPickupSpot`). This is the half that reaches
   * the person: the ordinary `order` category, where **email is on by
   * default** (`defaultChannelsFor`), so it arrives as mail as well as in
   * the app.
   *
   * It carries the spot **verbatim**, the way a moderation reason does
   * (M22): those words are the only thing telling somebody where to
   * walk, and a notification layer paraphrasing them is how a buyer ends
   * up at the wrong gate.
   */
  /**
   * The doorstep code for one own-fleet parcel, sent when the rider picks
   * it up (2026-12-01). Until then the buyer only saw it on the order
   * page, and nobody opens a website at the door. One message per job: a
   * multi-kitchen order has a parcel, and a code, per kitchen. A gift's
   * code still goes to the buyer — the recipient's number is never used.
   */
  async notifyBuyerOfDeliveryCode(jobId: string): Promise<void> {
    try {
      const job = await this.prisma.deliveryJob.findUnique({
        where: { id: jobId },
        select: {
          deliveryOtp: true,
          order: { select: { id: true, userId: true, orderNumber: true, ...BUYER_CONTACT_SELECT } },
        },
      });
      if (!job?.deliveryOtp) return;
      const { order } = job;

      await this.delivery.deliver({
        userId: order.userId,
        fallbackPhone: await this.buyerFallbackPhone(order),
        category: 'order',
        title: `Order ${order.orderNumber} is on its way`,
        body: `Give the rider code ${job.deliveryOtp} when it reaches you. Never share it before. ${this.trackLink()}`,
        refType: 'order',
        refId: order.id,
      });
    } catch (err) {
      this.logger.warn(`Could not send the delivery code for job ${jobId}: ${String(err)}`);
    }
  }

  async notifyBuyerOfPickupSpot(orderId: string): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { id: true, userId: true, orderNumber: true, pickupSpot: true, ...BUYER_CONTACT_SELECT },
      });
      if (!order?.pickupSpot) return;

      await this.delivery.deliver({
        userId: order.userId,
        fallbackPhone: await this.buyerFallbackPhone(order),
        category: 'order',
        title: `Where to collect order ${order.orderNumber}`,
        body: `${order.pickupSpot} ${this.trackLink()}`,
        refType: 'order',
        refId: order.id,
      });
    } catch (err) {
      this.logger.warn(`Could not send the pickup spot for order ${orderId}: ${String(err)}`);
    }
  }

  async notifyBuyerOfRefund(orderId: string, amount: number): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { id: true, userId: true, orderNumber: true, ...BUYER_CONTACT_SELECT },
      });
      if (!order) return;

      await this.delivery.deliver({
        userId: order.userId,
        fallbackPhone: await this.buyerFallbackPhone(order),
        category: 'wallet',
        title: `Refund for order ${order.orderNumber}`,
        body:
          `₹${amount.toFixed(2)} is back in your Homekrafted wallet. ` +
          `It is ready to spend now — it does not return to the card or UPI you paid with. ` +
          `See it at ${this.siteUrl()}/wallet`,
        refType: 'order',
        refId: order.id,
      });
    } catch (err) {
      this.logger.warn(`Could not notify buyer of refund for order ${orderId}: ${String(err)}`);
    }
  }

  /**
   * Tell each HomeKrafter with something in this order that it came in.
   *
   * One message per HomeKrafter, not per line — an order with three of
   * Anjali's jars pings Anjali once, and it names the items so she can
   * start without opening anything.
   */
  async notifyHomeKraftersOfNewOrder(orderId: string): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { include: ORDER_ITEM_MAKER_INCLUDE } },
      });
      if (!order) return;

      const byUser = new Map<string, OrderItemWithMaker[]>();
      for (const item of order.items) {
        const seller = makerSellerFor(item);
        if (!seller) continue;
        const items = byUser.get(seller.userId) ?? [];
        items.push(item);
        byUser.set(seller.userId, items);
      }

      const portal = `${this.siteUrl()}/seller/orders`;
      const makers = makersOf(order.items);
      const kind = orderKind(order.items);
      const title = kind === 'food'
        ? `New food order ${order.orderNumber}`
        : kind === 'craft' ? `New gift order ${order.orderNumber}` : `New order ${order.orderNumber}`;
      const action = kind === 'food'
        ? 'Accept and prepare the food for delivery'
        : kind === 'craft' ? 'Accept and pack the gifts for shipping' : 'Review and accept the order';

      await Promise.all(
        [...byUser.entries()].map(([userId, items]) => {
          const lines = items.map((item) => `${item.name} ×${item.quantity}`).join(', ');
          return this.delivery.deliver({
            userId,
            fallbackPhone: makers.get(userId),
            category: 'order',
            title,
            body: `${lines}. ${action}: ${portal}`,
            refType: 'sellerOrder',
            refId: order.id,
          });
        }),
      );
    } catch (err) {
      this.logger.warn(`Could not notify HomeKrafters for order ${orderId}: ${String(err)}`);
    }
  }

  /**
   * Tell each HomeKrafter in an order that it was cancelled.
   *
   * Separate from the buyer's cancellation message and genuinely
   * important: somebody may be halfway through cooking it.
   */
  async notifyHomeKraftersOfCancellation(orderId: string): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { include: ORDER_ITEM_MAKER_INCLUDE } },
      });
      if (!order) return;

      const kind = orderKind(order.items);
      await Promise.all(
        [...makersOf(order.items)].map(([userId, fallbackPhone]) =>
          this.delivery.deliver({
            userId,
            fallbackPhone,
            category: 'order',
            title: `Order ${order.orderNumber} was cancelled`,
            body: kind === 'food'
              ? 'Stop preparing the food if you had started. Nothing is owed for this order.'
              : kind === 'craft'
                ? 'Stop making or packing the gifts if you had started. Nothing is owed for this order.'
                : 'Stop work on this one if you had started. Nothing is owed for it.',
            refType: 'sellerOrder',
            refId: order.id,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Could not notify HomeKrafters of cancelled order ${orderId}: ${String(err)}`);
    }
  }

  /**
   * Tell each HomeKrafter in an order that **somebody else** moved it — the
   * payment landed, a rider/courier picked it up or delivered it, or an admin
   * overrode it. The HomeKrafter's own advance does not call this.
   * `cancelled` reuses the stop-work message.
   */
  /** `actingVendorId`: a HomeKrafter moved it themselves — tell only the others on the order. */
  async notifyHomeKraftersOfStatus(orderId: string, status: OrderStatus, actingVendorId?: string): Promise<void> {
    if (status === 'cancelled') return this.notifyHomeKraftersOfCancellation(orderId);
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { include: ORDER_ITEM_MAKER_INCLUDE } },
      });
      if (!order) return;
      const message = makerOrderMessage(status, order.orderNumber, actingVendorId !== undefined, orderKind(order.items));
      if (!message) return;

      await Promise.all(
        [...makersOf(order.items, actingVendorId)].map(([userId, fallbackPhone]) =>
          this.delivery.deliver({
            userId,
            fallbackPhone,
            category: 'order',
            title: message.title,
            body: `${message.body} ${this.siteUrl()}/seller/orders`,
            refType: 'sellerOrder',
            refId: order.id,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Could not notify HomeKrafters of ${status} on order ${orderId}: ${String(err)}`);
    }
  }

  /**
   * The phone to message a buyer on when their account has none (an
   * email-only signup): the phone on **their own** delivery address for this
   * order. Never on a gift — that address is the recipient's, and they must
   * not get the buyer's order updates (or learn the surprise).
   */
  private async buyerFallbackPhone(order: {
    userId: string;
    giftIsGift: boolean;
    shippingAddressIds: string[];
  }): Promise<string | undefined> {
    if (order.giftIsGift || order.shippingAddressIds.length === 0) return undefined;
    const address = await this.prisma.address.findFirst({
      where: { id: { in: order.shippingAddressIds }, userId: order.userId },
      select: { phone: true },
    });
    return address?.phone || undefined;
  }

  private siteUrl(): string {
    return this.config.get('siteUrl', { infer: true });
  }

  private trackLink(): string {
    return `Track it: ${this.siteUrl()}/account/orders`;
  }
}
