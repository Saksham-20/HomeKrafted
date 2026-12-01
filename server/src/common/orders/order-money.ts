import { OrderStatus, Prisma } from '@prisma/client';

/**
 * Which orders may be counted, and which may be called money
 * (2026-09-17).
 *
 * **Every order is written before it is paid.** `OrdersService.create`
 * inserts the row at `pending_payment` and empties the cart in the same
 * transaction; only the Razorpay webhook or `POST /orders/:id/pay` moves
 * it to `placed`. So every buyer who opens the payment sheet and closes
 * it — a dismissed modal, a lost connection, a closed tab, which is the
 * ordinary way a checkout ends — leaves a `pending_payment` row behind
 * carrying a full basket total that nobody ever paid.
 *
 * Four figures summed or counted those rows: the kitchen's own
 * "Today's revenue" and "Today's orders" (`SellerService.getDashboard`),
 * the platform's GMV and its daily GMV series
 * (`AdminDashboardService`), and the seller analytics revenue series.
 * Measured on a dev box with one real ₹640 wallet order and one
 * abandoned checkout for the same item: the kitchen's dashboard read
 * **₹1,280**. A home cook deciding what to buy tomorrow reads that
 * number.
 *
 * Two sets, because they answer different questions, and collapsing
 * them is how a cancellation stops being visible at all:
 *
 * - `COUNTED_ORDER_STATUSES` — *did an order happen?* Everything a buyer
 *   actually placed, cancellations included. A cancelled order is a real
 *   event a kitchen should see in its order count.
 * - `REVENUE_ORDER_STATUSES` — *is this money?* The same set less
 *   `cancelled`, because a cancellation refunds the buyer (M15: "a
 *   cancellation *does* refund"), so the kitchen never receives it.
 *   `returned` stays in deliberately: a return request moves no money on
 *   its own — an admin resolves it — so dropping it here would understate
 *   what a kitchen is actually owed.
 *
 * Neither is the payout rule. `SellerPayoutsService` pays on
 * `delivered` alone and stays the authority on money that has actually
 * been earned; these two describe what a *dashboard* may claim, which is
 * a looser and more immediate question ("nothing delivered yet today" is
 * not the same as "you sold nothing today").
 *
 * Prisma and raw SQL both need this, so it ships in both shapes. Never
 * inline the list at a call site: the whole defect was four call sites
 * each deciding for themselves, and three of them deciding nothing.
 *
 * **And a second thing is not an order at all: an abandoned one
 * (2026-09-19).** `POST /orders/:id/return-to-cart` takes an unpaid order
 * back into the buyer's basket — stock restored, order `cancelled`,
 * `abandonedAt` stamped. `cancelled` is in `COUNTED_ORDER_STATUSES` (a
 * cancellation is a real event a kitchen should see), so without a
 * second predicate every buyer who changed their mind at the payment
 * sheet would count as an order the kitchen received *and* a
 * cancellation — and `cancellationRate` is a public trust signal on the
 * maker's storefront. `notAbandonedWhere` / `notAbandonedSql` are that
 * predicate, and `countedOrderWhere` / `revenueOrderWhere` already carry
 * it, so a call site using either cannot forget it. Anything that counts
 * orders **without** going through this file (a bare `order.count`, a raw
 * join on `"Order"`) owes the same predicate — grep `abandonedAt`.
 */
export const COUNTED_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.placed,
  OrderStatus.confirmed,
  OrderStatus.packed,
  OrderStatus.shipped,
  OrderStatus.delivered,
  OrderStatus.cancelled,
  OrderStatus.returned,
];

export const REVENUE_ORDER_STATUSES: OrderStatus[] = COUNTED_ORDER_STATUSES.filter(
  (status) => status !== OrderStatus.cancelled,
);

/**
 * An order the buyer took back into their basket before paying
 * (`Order.abandonedAt` set) is not an order anybody has — see the doc
 * comment at the top of this file. `abandonedAt: null` for a Prisma
 * `where`; spread it into any query that counts orders and does not use
 * the two `*OrderWhere` constants below.
 */
export const notAbandonedWhere = { abandonedAt: null } as const;

/**
 * `{ status: { in: [...] }, abandonedAt: null }` for a Prisma `where`.
 *
 * The abandoned exclusion rides along with the status set on purpose: a
 * caller picks one of these two and gets the whole rule. It is redundant
 * for revenue (`cancelled` is already out of that set) and load-bearing
 * for the counted set, and giving the two the same shape means neither
 * can be "simplified" into forgetting it.
 */
export const countedOrderWhere = { status: { in: COUNTED_ORDER_STATUSES }, ...notAbandonedWhere } as const;
export const revenueOrderWhere = { status: { in: REVENUE_ORDER_STATUSES }, ...notAbandonedWhere } as const;

/**
 * The same two sets as SQL fragments, for the `$queryRaw` call sites —
 * `WHERE o."status" IN ${revenueStatusSql}`.
 *
 * Built from the arrays above rather than typed out as SQL text, so a
 * new `OrderStatus` value cannot land in one shape and be forgotten in
 * the other. Each value is cast to the enum type explicitly, which is
 * what a parameterised comparison against a Postgres enum column needs.
 */
function statusListSql(statuses: OrderStatus[]): Prisma.Sql {
  return Prisma.sql`(${Prisma.join(statuses.map((status) => Prisma.sql`${status}::"OrderStatus"`))})`;
}

export const revenueStatusSql = statusListSql(REVENUE_ORDER_STATUSES);
export const countedStatusSql = statusListSql(COUNTED_ORDER_STATUSES);

/** A column reference, qualified with the query's alias for `"Order"` when there is one. */
function orderColumnSql(alias: string | undefined, column: string): Prisma.Sql {
  // The alias goes into the SQL text, not a parameter (an identifier cannot
  // be bound), so it is restricted to a plain identifier — every caller
  // passes a literal, and a value from anywhere else fails here rather than
  // reaching the query.
  if (alias !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) {
    throw new Error(`order-money: "${alias}" is not a plain SQL identifier`);
  }
  return Prisma.raw(alias ? `${alias}."${column}"` : `"${column}"`);
}

/**
 * `"abandonedAt" IS NULL` for a `$queryRaw` call site, qualified with the
 * alias the query gave `"Order"` (`notAbandonedSql('o')` → `o."abandonedAt"
 * IS NULL`; no alias for an unaliased `FROM "Order"`).
 */
export function notAbandonedSql(alias?: string): Prisma.Sql {
  return Prisma.sql`${orderColumnSql(alias, 'abandonedAt')} IS NULL`;
}

/**
 * The whole revenue / counted rule as one SQL condition — the status set
 * **and** the abandoned exclusion — so a raw call site takes one fragment
 * and cannot take half of it: `WHERE ${revenueOrderSql('o')}`. Prefer
 * these to `revenueStatusSql` / `countedStatusSql` on their own, which
 * exist for the pieces and for `order-money.spec.ts`.
 */
export function revenueOrderSql(alias?: string): Prisma.Sql {
  return Prisma.sql`${orderColumnSql(alias, 'status')} IN ${revenueStatusSql} AND ${notAbandonedSql(alias)}`;
}

export function countedOrderSql(alias?: string): Prisma.Sql {
  return Prisma.sql`${orderColumnSql(alias, 'status')} IN ${countedStatusSql} AND ${notAbandonedSql(alias)}`;
}
