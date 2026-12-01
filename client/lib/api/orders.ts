import type {
  Order,
  OrderDeliveryMode,
  OrderGift,
  OrderItem,
  OrderShipment,
  PaymentMethod,
} from "@/lib/types";
import { nextOrderNumber } from "@/lib/data/orders";
import { currentUser } from "@/lib/data/user";
import { computeShipping, DEFAULT_DELIVERY_RULE } from "@/lib/cart/pricing";
import { deliveryDateOptions } from "@/lib/schedule";
import { http, isMockMode } from "./http";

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
}

/** Mock-mode-only in-memory order "table" — see `createOrder`'s doc comment. */
const orders: Order[] = [];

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
      giftWrap: line.giftWrap ?? false,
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
    },
    { idempotencyKey: input.idempotencyKey },
  );
}

/** `GET /orders/:id` — owner-scoped full order detail. */
export async function getOrder(id: string): Promise<Order | undefined> {
  if (isMockMode()) return orders.find((o) => o.id === id);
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
    const order = orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found");
    order.status = "cancelled";
    order.refundReason = reason;
    return order;
  }
  return http.post<Order>(`/orders/${encodeURIComponent(orderId)}/cancel`, { reason });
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
