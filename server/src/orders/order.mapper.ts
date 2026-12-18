import { Order, OrderItem, OrderShipment, ProductKind } from '@prisma/client';

/** `product` is optional: only queries that select it (`ORDER_INCLUDE` in orders.service) get each line's kind. */
type OrderItemWithKind = OrderItem & { product?: { kind: ProductKind } | null };

export type OrderWithRelations = Order & { items: OrderItemWithKind[]; shipments: OrderShipment[] };

/** `food` when every line is food, `craft` when every line is craft or a hamper; otherwise undefined (mixed or unknown). */
function itemsKindOf(items: OrderItemWithKind[]): 'food' | 'craft' | undefined {
  if (items.length === 0) return undefined;
  if (items.every((i) => !i.hamperId && i.product?.kind === 'food')) return 'food';
  if (items.every((i) => i.hamperId || i.product?.kind === 'craft')) return 'craft';
  return undefined;
}

/**
 * `OrderStatus`'s Prisma enum member for the M8.1→M8.2 seam is declared
 * `pending_payment` (Prisma enum identifiers can't contain a hyphen) and
 * `@map("pending-payment")`s the underlying DB value — but the Prisma
 * Client always returns the declared identifier at runtime, not the
 * mapped DB value (same reasoning as `dietary-tag.util.ts`). Converts to
 * the hyphenated form the frontend contract expects.
 */
export function orderStatusToFrontend(status: OrderWithRelations['status']): string {
  return status === 'pending_payment' ? 'pending-payment' : status;
}

export function mapOrder(order: OrderWithRelations) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
    status: orderStatusToFrontend(order.status),
    items: order.items.map((i) => ({
      id: i.id,
      productId: i.productId ?? undefined,
      sku: i.sku ?? undefined,
      hamperId: i.hamperId ?? undefined,
      name: i.name,
      quantity: i.quantity,
      price: Number(i.price),
      addressId: i.addressId,
      giftWrap: i.giftWrap,
      // 2026-12-18 — food or gift, so every screen can word the line right.
      ...(i.product ? { kind: i.product.kind } : {}),
      // G4 + gift wrap (2026-12-13): what to put on it, and what part of `price` the extras were.
      ...(i.personalisation ? { personalisation: i.personalisation } : {}),
      ...(i.giftWrapFee !== null ? { giftWrapFee: Number(i.giftWrapFee) } : {}),
      ...(i.personalisationFee !== null ? { personalisationFee: Number(i.personalisationFee) } : {}),
    })),
    itemsKind: itemsKindOf(order.items),
    shippingAddressIds: order.shippingAddressIds,
    shipments: order.shipments.map((s) => ({
      addressId: s.addressId,
      deliveryDate: s.deliveryDate ? s.deliveryDate.toISOString() : undefined,
        // 2026-11-29 — a `DELIVERY_SLOTS` id or `express`; absent = no time asked.
        deliverySlot: s.deliverySlot ?? undefined,
    })),
    // 2026-11-29 — same-day express; its fee is already inside the delivery fee.
    expressDelivery: order.expressDelivery,
    gift: order.giftIsGift
      ? {
          isGift: true,
          recipientName: order.giftRecipientName ?? undefined,
          recipientAddressId: order.giftRecipientAddressId ?? undefined,
          hidePrice: order.giftHidePrice,
          message: order.giftMessage ?? undefined,
        }
      : undefined,
    placedAt: order.placedAt.toISOString(),
    subtotal: Number(order.subtotal),
    shippingFee: Number(order.shippingFee),
    total: Number(order.total),
    walletApplied: Number(order.walletApplied),
    cashbackEarned: Number(order.cashbackEarned),
    refundStatus: order.refundStatus,
    // M15 — what the buyer said and when. The order detail screen shows
    // the reason back to them, so "we're looking at it" has something
    // concrete attached rather than a bare status word.
    refundReason: order.refundReason ?? undefined,
    refundRequestedAt: order.refundRequestedAt?.toISOString(),
    cancelledAt: order.cancelledAt?.toISOString(),
    deliveredAt: order.deliveredAt?.toISOString(),
    paymentMethod: order.paymentMethod,
    // 2026-09-17 — how it gets there. `standard` on every pre-existing
    // row; `isb-campus` is the hand-delivery the buyer chose, and the
    // order screens read it to say so rather than promising a courier.
    deliveryMode: order.deliveryMode === 'isb_campus' ? ('isb-campus' as const) : ('standard' as const),
    // Where to collect a campus order, once an operator has named one
    // (2026-09-17). NULL until then — the screens say "we'll message you"
    // rather than inventing a spot.
    pickupSpot: order.pickupSpot ?? undefined,
  };
}
