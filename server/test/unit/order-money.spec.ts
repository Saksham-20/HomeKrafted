import { OrderStatus } from '@prisma/client';
import {
  COUNTED_ORDER_STATUSES,
  REVENUE_ORDER_STATUSES,
  countedOrderSql,
  countedOrderWhere,
  notAbandonedSql,
  notAbandonedWhere,
  revenueOrderSql,
  revenueOrderWhere,
  revenueStatusSql,
  countedStatusSql,
} from '../../src/common/orders/order-money';

/**
 * Regression: an abandoned checkout counted as revenue
 * Found by /qa on 2026-09-17
 * Report: .gstack/qa-reports/qa-report-localhost-2026-09-17.md
 *
 * Every order is written at `pending_payment` before it is paid and the
 * cart is emptied in the same transaction, so closing the payment sheet
 * leaves a row carrying a full basket total nobody paid. Four figures
 * summed those rows. Measured on a dev box with one paid ₹640 order and
 * one abandoned checkout for the same item, the kitchen's dashboard read
 * ₹1,280.
 *
 * Expected values are reasoned from the enum, never recorded from a run
 * (docs/TESTS.md).
 */
describe('order money status sets', () => {
  it('never counts an order that was written but never paid', () => {
    expect(COUNTED_ORDER_STATUSES).not.toContain(OrderStatus.pending_payment);
    expect(REVENUE_ORDER_STATUSES).not.toContain(OrderStatus.pending_payment);
  });

  it('counts a cancelled order as an order, but never as money', () => {
    // A cancellation is a real event a kitchen should see in its order
    // count; it also refunds the buyer (M15), so it is not income.
    expect(COUNTED_ORDER_STATUSES).toContain(OrderStatus.cancelled);
    expect(REVENUE_ORDER_STATUSES).not.toContain(OrderStatus.cancelled);
  });

  it('keeps a returned order in revenue, because a return moves no money on its own', () => {
    // M15: a return request is resolved by an admin. Dropping it here
    // would understate what a kitchen is owed.
    expect(REVENUE_ORDER_STATUSES).toContain(OrderStatus.returned);
  });

  it('treats every fulfilment status between placed and delivered as both', () => {
    for (const status of [
      OrderStatus.placed,
      OrderStatus.confirmed,
      OrderStatus.packed,
      OrderStatus.shipped,
      OrderStatus.delivered,
    ]) {
      expect(COUNTED_ORDER_STATUSES).toContain(status);
      expect(REVENUE_ORDER_STATUSES).toContain(status);
    }
  });

  /**
   * A new `OrderStatus` value must not land in the enum and silently
   * default into neither set — that is how `pending_payment` itself went
   * uncounted-for for a year. Every value is accounted for explicitly.
   */
  it('accounts for every OrderStatus value', () => {
    const all = Object.values(OrderStatus);
    const accountedFor = new Set<string>([...COUNTED_ORDER_STATUSES, OrderStatus.pending_payment]);
    expect([...all].sort()).toEqual([...accountedFor].sort());
  });

  it('exposes the same sets as Prisma where clauses, each carrying the abandoned exclusion', () => {
    // The exclusion rides with the status set so a caller who picks either
    // constant gets the whole rule and cannot forget half of it.
    expect(countedOrderWhere).toEqual({ status: { in: COUNTED_ORDER_STATUSES }, abandonedAt: null });
    expect(revenueOrderWhere).toEqual({ status: { in: REVENUE_ORDER_STATUSES }, abandonedAt: null });
    expect(notAbandonedWhere).toEqual({ abandonedAt: null });
  });

  /**
   * The raw-SQL call sites (`SellerService.getDashboard`'s today-revenue
   * sum and `computeGmvSeries`) interpolate these fragments, so a value
   * that fell out of the array must fall out of the SQL with it.
   */
  it('builds SQL fragments from the same arrays, parameterised and enum-cast', () => {
    expect(revenueStatusSql.values).toEqual(REVENUE_ORDER_STATUSES);
    expect(countedStatusSql.values).toEqual(COUNTED_ORDER_STATUSES);
    expect(revenueStatusSql.sql).toContain('"OrderStatus"');
    // Parameterised, not pasted: no status name appears in the SQL text.
    expect(revenueStatusSql.sql).not.toContain('delivered');
  });

  /**
   * An order the buyer took back into their basket before paying
   * (`POST /orders/:id/return-to-cart`) is `cancelled` with `abandonedAt`
   * set. `cancelled` is in the counted set — a cancellation a kitchen
   * caused is a real event — so the status set alone would count every
   * changed mind as an order *and* a cancellation, and `cancellationRate`
   * is a public trust signal. The abandoned exclusion is a separate
   * predicate on purpose: the status sets still say what they always did.
   */
  it('keeps abandoned orders out of the counted set through the predicate, not the status list', () => {
    // Still counted by status — the exclusion is `abandonedAt`, so a
    // cancellation a kitchen or buyer caused keeps showing.
    expect(COUNTED_ORDER_STATUSES).toContain(OrderStatus.cancelled);
    expect(countedOrderWhere.abandonedAt).toBeNull();
  });

  describe('SQL fragments for the raw call sites', () => {
    it('qualifies the abandoned predicate with the alias the query gave "Order"', () => {
      expect(notAbandonedSql('o').sql).toBe('o."abandonedAt" IS NULL');
      expect(notAbandonedSql().sql).toBe('"abandonedAt" IS NULL');
      // A bare predicate: nothing parameterised, nothing to inject.
      expect(notAbandonedSql('o').values).toEqual([]);
    });

    it('refuses an alias that is not a plain identifier', () => {
      // The alias is pasted into SQL text (an identifier cannot be bound),
      // so anything else must fail here rather than reach a query.
      expect(() => notAbandonedSql('o; DROP TABLE "Order"')).toThrow(/plain SQL identifier/);
      expect(() => notAbandonedSql('o"')).toThrow(/plain SQL identifier/);
      expect(() => revenueOrderSql('1x')).toThrow(/plain SQL identifier/);
    });

    it('builds the whole revenue rule — status set and exclusion — as one condition', () => {
      const fragment = revenueOrderSql('o');
      expect(fragment.sql).toContain('o."status" IN');
      expect(fragment.sql).toContain('"OrderStatus"');
      expect(fragment.sql).toMatch(/AND o\."abandonedAt" IS NULL$/);
      // Parameterised statuses, in the same order as the array.
      expect(fragment.values).toEqual(REVENUE_ORDER_STATUSES);
    });

    it('builds the whole counted rule the same way, with no alias for an unaliased query', () => {
      const fragment = countedOrderSql();
      expect(fragment.sql).toMatch(/^"status" IN/);
      expect(fragment.sql).toMatch(/AND "abandonedAt" IS NULL$/);
      expect(fragment.values).toEqual(COUNTED_ORDER_STATUSES);
    });
  });
});
