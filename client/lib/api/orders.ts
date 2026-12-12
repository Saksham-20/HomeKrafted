import type {
  Order,
  OrderDeliveryMode,
  OrderGift,
  OrderItem,
  OrderShipment,
  PaymentMethod,
} from "@/lib/types";
import { makePendingPaymentFixture, nextOrderNumber } from "@/lib/data/orders";
import { currentUser } from "@/lib/data/user";
import { computeShipping, DEFAULT_DELIVERY_RULE } from "@/lib/cart/pricing";
import { deliveryDateOptions } from "@/lib/schedule";
import {
  ORDER_NOT_PENDING,
  RETURN_TO_CART_UNSUPPORTED,
} from "@/lib/orders/pending-payment";
import { ApiError, http, isMockMode } from "./http";

/**
 * Static content today — no delivery-date-options endpoint, so this stays
 * client-side (`docs/API.md`).
 *
 * Computed **per call**, never at module scope: the list rolls from
 * tomorrow, so a value captured once outlives its own first entry. Call
 * it from the browser — the buyer's "today" is not the VPS's, which runs
 * `Etc/UTC`.
 */
export async function getDeliveryDateOptions() {
  return deliveryDateOptions();
}

export interface CreateOrderLineInput {
  productId?: string;
  sku?: string;
  hamperId?: string;
  name: string;
  quantity: number;
  price: number;
  addressId: string;
  giftWrap?: boolean;
}

export interface CreateOrderInput {
  /** Mock-mode-only — the real `POST /orders` derives every line from the caller's own server-side `Cart`, never a client-submitted line list (`docs/API.md` "Server-authoritative pricing"). Ignored in real mode. */
  lines: CreateOrderLineInput[];
  /** Real mode: which saved address unassigned lines ship to, if the caller didn't split every line explicitly. */
  defaultAddressId?: string;
  shipments: OrderShipment[];
  gift?: OrderGift;
  paymentMethod: PaymentMethod;
  /** Mock-mode-only display value — the real endpoint computes `walletApplied` itself from `paymentMethod`. */
  walletApplied: number;
  /**
   * One key per checkout attempt. Sending it is what makes a repeated
   * submit return the *same* order instead of creating another one —
   * without it, the only thing preventing a duplicate purchase is a React
   * state flag, which is not a lock (see `OrdersService.create`). Callers
   * must keep the key stable across retries of the same intended purchase
   * and generate a fresh one for a genuinely new order.
   */
  idempotencyKey?: string;
  /**
   * Hand-delivery onto the ISB campus (2026-09-17). Absent means
   * `"standard"`, so nothing that existed before this sends it.
   *
   * The server writes the destination itself for a campus order and
   * ignores `defaultAddressId` and every per-line address
   * (`server/src/common/delivery/isb-campus.ts`) — so this is a request
   * for a way of delivering, not an address.
   */
  deliveryMode?: OrderDeliveryMode;
  /**
   * Where on campus to hand it over. **Optional, and checkout no longer
   * asks** (2026-09-17) — `Order.pickupSpot`, set by an admin once the
   * parcel is packed, is what the buyer is told. Accepted if a client
   * still sends it.
   */
  campusDrop?: string;
  /** A number to ring on arrival, if it differs from the one on the account. */
  campusPhone?: string;
  /**
   * Same-day express (2026-11-29) on a scheduled-delivery basket. The server
   * sets today and the `express` slot and adds `expressDeliveryFee`; the
   * shipments' own date/slot are ignored.
   */
  express?: boolean;
  /** Mock mode only: the express fee to add, as the server would from settings. */
  expressFee?: number;
  /** "Gift wrap this order": the server wraps every line (2026-12-13). */
  giftWrap?: boolean;
}

/** Mock-mode-only in-memory order "table" — see `createOrder`'s doc comment. */
const orders: Order[] = [];

/**
 * Mock mode's one order that was created and never paid — see
 * `makePendingPaymentFixture`. Kept apart from `orders` on purpose:
 * `getPlacedOrders()` feeds the seller and admin mock modules, and an
 * unpaid order belongs on neither a maker's queue nor the admin's GMV.
 *
 * **Built on first use, never at module scope.** The native app compiles
 * this file, and there `@/lib/data/*` resolves to a stub that *throws on any
 * read* (`mobile/src/platform/mock-data-stub.ts`) — safe only while every
 * fixture is touched behind `isMockMode()`. A module-scope call would read
 * one at import time and take the whole app down on launch. Everything that
 * reaches this is a mock branch.
 */
let buyerFixtureOrders: Order[] | undefined;
function buyerFixtures(): Order[] {
  if (!buyerFixtureOrders) buyerFixtureOrders = [makePendingPaymentFixture()];
  return buyerFixtureOrders;
}

/** Ids the mock has returned to the basket. The real buyer list omits those (`Order.abandonedAt`); so does this. */
const abandonedFixtureIds = new Set<string>();

function findMockOrder(id: string): Order | undefined {
  return orders.find((o) => o.id === id) ?? buyerFixtures().find((o) => o.id === id);
}

/**
 * Mock mode only: the buyer-facing extras the history list adds on top of
 * `getPlacedOrders()`. Empty in real mode, where the server is the list.
 * An order returned to the basket drops out, the way it does server-side —
 * it is not an order the buyer has.
 */
export function getMockBuyerFixtureOrders(): Order[] {
  if (!isMockMode()) return [];
  return buyerFixtures().filter((o) => !abandonedFixtureIds.has(o.id));
}

/**
 * Real mode: `POST /orders` — creates an order from the caller's current
 * server-side cart (`CartContext` keeps that in sync on every add/update/
 * remove, so by the time Checkout calls this the server cart already
 * matches what's on screen). Starts `status: "pending-payment"` for every
 * `paymentMethod` (see `docs/API.md`'s M8.2 seam notes) — a
 * `"wallet"`-paid order still needs an explicit `payOrder()` call
 * afterward (`CheckoutClient` does this), `"razorpay"` needs the Checkout
 * SDK + webhook, and `"cod"` has no follow-up transition yet (a
 * server-side gap flagged in `docs/API.md`, not fixable from the client).
 *
 * Mock mode keeps the pre-M8.4a in-memory placement (computes
 * subtotal/shipping from `input.lines`, starts `status: "placed"`
 * directly — no pending-payment staging in the mock).
 */
export async function createOrder(input: CreateOrderInput): Promise<Order> {
  if (isMockMode()) {
    const subtotal = input.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    // Mock mode charges what the server would: nothing for a campus
    // order, whatever the rule says. A mock branch that skips a rule is
    // a rule the only people who can test it never see.
    const shippingFee =
      (input.deliveryMode === "isb-campus" ? 0 : computeShipping(subtotal, DEFAULT_DELIVERY_RULE)) +
      (input.express ? (input.expressFee ?? 0) : 0);
    const total = subtotal + shippingFee;

    const items: OrderItem[] = input.lines.map((line, index) => ({
      id: `oi-${Date.now()}-${index}`,
      productId: line.productId,
      sku: line.sku,
      hamperId: line.hamperId,
      name: line.name,
      quantity: line.quantity,
      price: line.price,
      addressId: line.addressId,
      giftWrap: (line.giftWrap ?? false) || input.giftWrap === true,
    }));

    const shippingAddressIds = [...new Set(input.shipments.map((s) => s.addressId))];

    const order: Order = {
      id: `ord-${Date.now()}`,
      orderNumber: nextOrderNumber(),
      userId: currentUser.id,
      status: "placed",
      items,
      shippingAddressIds,
      // Express is today and the `express` slot, set the way the server sets
      // it (`common/delivery/slots.ts#planDelivery`) — today in IST.
      shipments: input.express
        ? input.shipments.map((s) => ({
            ...s,
            deliveryDate: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
            deliverySlot: "express",
          }))
        : input.shipments,
      gift: input.gift,
      placedAt: new Date().toISOString(),
      subtotal,
      shippingFee,
      total,
      walletApplied: Math.min(input.walletApplied, total),
      // Order cashback was removed (2026-09-19); the server snapshots 0.
      cashbackEarned: 0,
      refundStatus: "none",
      paymentMethod: input.paymentMethod,
      expressDelivery: input.express || undefined,
    };

    orders.push(order);
    return order;
  }

  return http.post<Order>(
    "/orders",
    {
      defaultAddressId: input.defaultAddressId,
      shipments: input.shipments,
      gift: input.gift,
      paymentMethod: input.paymentMethod,
      deliveryMode: input.deliveryMode,
      campusDrop: input.campusDrop,
      campusPhone: input.campusPhone,
      express: input.express || undefined,
      giftWrap: input.giftWrap || undefined,
    },
    { idempotencyKey: input.idempotencyKey },
  );
}

/** `GET /orders/:id` — owner-scoped full order detail. */
export async function getOrder(id: string): Promise<Order | undefined> {
  if (isMockMode()) return findMockOrder(id);
  try {
    return await http.get<Order>(`/orders/${encodeURIComponent(id)}`);
  } catch {
    return undefined;
  }
}

/**
 * `POST /orders/:id/pay` — completes the `pending-payment -> placed` seam
 * for a `paymentMethod: "wallet"` order: debits the wallet
 * atomically (`docs/API.md` "Orders (owner-scoped)"). Called by
 * `CheckoutClient` right after `createOrder()` when the shopper paid by
 * wallet — `402 INSUFFICIENT_BALANCE` if the live balance can't cover it
 * (a narrow race — the UI already gates the wallet option on a sufficient
 * balance).
 */
export async function payOrder(orderId: string, idempotencyKey?: string): Promise<Order> {
  if (isMockMode()) {
    // Refuses the way the server does, so a screen built in mock mode meets
    // the same three answers: unknown, wrong method, already settled. The
    // wallet *ledger* is not here — in mock mode it lives in the wallet
    // store, which the caller debits (`useCompletePayment`).
    const order = findMockOrder(orderId);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found");
    if (order.paymentMethod !== "wallet") {
      throw new ApiError(
        400,
        "BAD_REQUEST",
        `Order payment method is "${order.paymentMethod}", not "wallet" — pay via POST /payments/razorpay/order instead`,
      );
    }
    if (order.status !== "pending-payment") {
      throw new ApiError(409, "CONFLICT", `Order is not awaiting payment (status: ${order.status})`);
    }
    order.status = "placed";
    return { ...order };
  }
  return http.post<Order>(`/orders/${encodeURIComponent(orderId)}/pay`, undefined, { idempotencyKey });
}

/**
 * Real mode: `GET /orders` (mine, newest first) — every order of the
 * signed-in account, not just ones placed this session (unlike the
 * pre-M8.4a mock's in-memory array).
 */
export async function getPlacedOrders(): Promise<Order[]> {
  if (isMockMode()) return orders;
  const page = await http.get<{ items: Order[]; page: number; pageSize: number; total: number }>(
    "/orders",
    { query: { pageSize: 100 } },
  );
  return page.items;
}

/** One line of a reorder attempt that made it into the cart. */
export interface ReorderAdded {
  name: string;
  quantity: number;
}

/** One that didn't, and why — shown to the buyer rather than dropped silently. */
export interface ReorderSkipped {
  name: string;
  reason: string;
}

export interface ReorderResult {
  added: ReorderAdded[];
  skipped: ReorderSkipped[];
}

/**
 * `POST /orders/:id/reorder` (M15) — puts a past order back in the cart.
 *
 * Checked server-side against today's catalogue, so partial success is
 * the normal outcome: a home kitchen pauses items, sells out, and retires
 * weights between one order and the next. The caller must render
 * `skipped` — a reorder that quietly drops half the order is worse than
 * one that says which half.
 *
 * Mock mode has no server cart to add to, so it reports nothing added
 * rather than faking a result.
 */
export async function reorder(orderId: string): Promise<ReorderResult> {
  if (isMockMode()) return { added: [], skipped: [] };
  return http.post<ReorderResult>(`/orders/${encodeURIComponent(orderId)}/reorder`, {});
}

/**
 * Cancel an order (M15). Allowed up to `confirmed` — once a home cook
 * has packed it, the cost of a cancellation lands on them, so after that
 * the path is a return. Restocks, and refunds to the wallet if money was
 * actually taken (a `pending-payment` order never captured any).
 *
 * `reason` is optional here and required for a return: someone cancelling
 * a minute after checkout has usually just changed their mind.
 */
export async function cancelOrder(orderId: string, reason?: string): Promise<Order> {
  if (isMockMode()) {
    const order = findMockOrder(orderId);
    if (!order) throw new Error("Order not found");
    order.status = "cancelled";
    order.refundReason = reason;
    return order;
  }
  return http.post<Order>(`/orders/${encodeURIComponent(orderId)}/cancel`, { reason });
}

/** One line of an order that went back into the basket. */
export interface ReturnToCartRestored {
  name: string;
  quantity: number;
}

/** One line that could not, and why — the server's own sentence, shown verbatim. */
export interface ReturnToCartSkipped {
  name: string;
  reason: string;
}

export interface ReturnToCartResult {
  orderId: string;
  orderNumber: string;
  restored: ReturnToCartRestored[];
  skipped: ReturnToCartSkipped[];
}

/**
 * `POST /orders/:id/return-to-cart` (2026-09-19) — take an unpaid order's
 * items back into the basket and call the order off.
 *
 * Checkout writes an order at `pending_payment` and empties the basket in
 * the same transaction, so a buyer who closes the payment sheet is left
 * with a saved order and nothing in their cart. This is the way back: one
 * server transaction restocks, closes the open Razorpay order, cancels the
 * order (marked abandoned, so it leaves the buyer's list) and rebuilds the
 * basket from the order's own lines. A client-only "cancel, then reorder"
 * cannot do that — it is not atomic, it reprices at today's catalogue and
 * it loses gift wrap, hampers and per-line addresses.
 *
 * Refusals the screen branches on by `error.code` (never the sentence):
 * `ORDER_NOT_PENDING` (409 — already paid or cancelled), `PAYMENT_IN_FLIGHT`
 * (409 — a payment may be going through, so nothing is touched) and
 * `RETURN_TO_CART_UNSUPPORTED` (400 — cash on delivery).
 *
 * Keyed on the order, not the click: a timeout that provokes a retry must
 * replay the first answer rather than meet `ORDER_NOT_PENDING` for a call
 * that had in fact succeeded. One order can only be returned once, so a
 * per-order key can never suppress a genuinely new attempt.
 *
 * Partial success is the normal outcome: a line the maker has since paused,
 * or that clashes with another maker's basket, is in `skipped`, not thrown.
 * The caller must render it. In mock mode the basket lives in
 * `CartContext`, out of this layer's reach, so the mock reports every line
 * as restored and `useReturnToCart` puts them back through `addItem`.
 */
export async function returnOrderToCart(orderId: string): Promise<ReturnToCartResult> {
  if (isMockMode()) {
    const order = findMockOrder(orderId);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found");
    if (order.paymentMethod === "cod") {
      throw new ApiError(400, RETURN_TO_CART_UNSUPPORTED, "A cash-on-delivery order can't be returned to your basket.");
    }
    if (order.status !== "pending-payment") {
      throw new ApiError(409, ORDER_NOT_PENDING, `This order is no longer awaiting payment (${order.status}).`);
    }
    order.status = "cancelled";
    order.cancelledAt = new Date().toISOString();
    abandonedFixtureIds.add(order.id);
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      restored: order.items.map((item) => ({ name: item.name, quantity: item.quantity })),
      skipped: [],
    };
  }
  return http.post<ReturnToCartResult>(`/orders/${encodeURIComponent(orderId)}/return-to-cart`, undefined, {
    idempotencyKey: `return-to-cart-${orderId}`,
  });
}

/**
 * Request a return on a delivered order (M15). **Moves no money** — it
 * records the claim and hands it to a human, because whether a homemade
 * jar that "tasted off" earns a refund is a judgement call, and
 * auto-refunding would make the most abusable path the most frictionless
 * one. Closes 7 days after delivery.
 */
export async function requestReturn(orderId: string, reason: string): Promise<Order> {
  if (isMockMode()) {
    const order = orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    order.refundStatus = "requested";
    order.refundReason = reason;
    return order;
  }
  return http.post<Order>(`/orders/${encodeURIComponent(orderId)}/return`, { reason });
}
