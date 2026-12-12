import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LaundryBookingStatus, OrderStatus, Prisma, SnackOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { OrdersService } from '../orders/orders.service';
import { mapOrder } from '../orders/order.mapper';
import { BOOKING_INCLUDE, mapLaundryBooking } from '../laundry/laundry.mapper';
import { mapSnackOrder } from '../seller/mappers/snack-order.mapper';
import { AdminAuditLogService } from './audit-log.service';
import { OrderNotificationsService } from '../orders/order-notifications.service';
import { isCampusDelivery } from '../common/delivery/isb-campus';
import { notAbandonedWhere } from '../common/orders/order-money';
import { ListAdminOrdersQueryDto } from './dto/list-admin-orders.query.dto';

export type AdminOrderType = 'marketplace' | 'laundry' | 'snack';

const ORDER_INCLUDE = { items: true, shipments: true } satisfies Prisma.OrderInclude;
const SNACK_ORDER_INCLUDE = { items: true } satisfies Prisma.SnackOrderInclude;

/** Frontend-hyphenated status string -> the Prisma enum's declared identifier, per order kind — the reverse of `order.mapper.ts#orderStatusToFrontend` etc. Used only by the admin status-override endpoint (a seller's own `advance` methods only ever step forward one stage, never take an arbitrary target). */
const ORDER_STATUS_MAP: Record<string, OrderStatus> = {
  'pending-payment': 'pending_payment',
  placed: 'placed',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  delivered: 'delivered',
  cancelled: 'cancelled',
  returned: 'returned',
};

const LAUNDRY_STATUS_MAP: Record<string, LaundryBookingStatus> = {
  scheduled: 'scheduled',
  'picked-up': 'picked_up',
  'in-progress': 'in_progress',
  'out-for-delivery': 'out_for_delivery',
  delivered: 'delivered',
  cancelled: 'cancelled',
};

const SNACK_STATUS_MAP: Record<string, SnackOrderStatus> = {
  received: 'received',
  accepted: 'accepted',
  'out-for-delivery': 'out_for_delivery',
  delivered: 'delivered',
};

/**
 * Statuses the override endpoint refuses, per order kind.
 *
 * **This is a money rule, not a UI preference (M27).** `overrideStatus`
 * writes a status and notifies the buyer. That is all it does. The real
 * cancellation path (`OrdersService#cancelOrder`) additionally refunds to
 * the wallet, restocks every line, reverses the cashback placement
 * credited, and stamps `cancelledAt` — all in one transaction. So an
 * admin setting "cancelled" here would tell a customer their order was
 * cancelled while moving no money at all, leaving stock decremented and
 * `cancelledAt` null. The buyer then has a cancellation notification and
 * no refund, which is the worst possible version of this bug because it
 * looks handled.
 *
 * Enforced here rather than only by omitting the option from
 * `statusOptions`: a client-side exclusion is a suggestion, and this
 * endpoint is reachable by any admin session with curl.
 *
 * Returns is the same shape — `POST /admin/orders/:type/:id/refund` and
 * the returns queue own that transition, including the money.
 */
const OVERRIDE_FORBIDDEN: Record<AdminOrderType, Record<string, string>> = {
  marketplace: {
    cancelled:
      'Cancel the order through the order cancel path instead — it refunds the buyer, restocks the items and reverses the cashback. This control only records a status.',
    returned:
      'Resolve the return through the returns queue instead — it decides the refund. This control only records a status.',
  },
  laundry: {
    cancelled:
      'Cancel the booking through the booking cancel path instead — this control only records a status and moves no money.',
  },
  // Snack orders are WhatsApp-origin with no wallet behind them, so none
  // of their statuses move money and every one is safe to record here.
  snack: {},
};

/** Why `overrideStatus` refuses an order the buyer took back into their basket. */
export const ABANDONED_ORDER_OVERRIDE_MESSAGE =
  'This order was never paid — the buyer took it back into their basket before paying, so it is not an order and its status cannot be changed. If they did pay afterwards, the money is already in their wallet.';

/**
 * The statuses an admin may actually pick, per kind — what the summary
 * endpoint hands the client so it never has to mirror the maps above.
 *
 * Named `statusOptions`, deliberately not `allowedStatuses`: these maps
 * are flat lookup tables with no notion of which transitions are legal
 * from the current state, so a name promising "allowed" would be a claim
 * the server does not check, and the next reader would trust it.
 */
export function statusOptionsFor(type: AdminOrderType): string[] {
  const map =
    type === 'marketplace'
      ? ORDER_STATUS_MAP
      : type === 'laundry'
        ? LAUNDRY_STATUS_MAP
        : SNACK_STATUS_MAP;
  return Object.keys(map).filter((s) => !(s in OVERRIDE_FORBIDDEN[type]));
}

export interface AdminOrderSummary {
  /** `${type}:${the underlying record's id}` — unique across all 3 source tables. */
  id: string;
  type: AdminOrderType;
  reference: string;
  customerName: string;
  customerPhone?: string;
  /** The `User.id` a wallet refund would credit — set for marketplace orders + laundry bookings (both carry a real `userId`), `undefined` for snack orders (WhatsApp-only, no registered account/wallet). */
  customerUserId?: string;
  sellerNames: string[];
  status: string;
  total: number;
  placedAt: string;
  /**
   * Statuses this order may be overridden to — server-derived, present
   * only on the single-order `summary` response. See `statusOptionsFor`.
   * Empty for an abandoned order: its status is not something to correct.
   */
  statusOptions?: string[];
  /**
   * Set (marketplace only, and only when true) on an order the buyer took
   * back into their basket before paying (`Order.abandonedAt`). It reads
   * `cancelled` like any cancellation, but it was never paid and never an
   * order anybody had — so it is left out of the browse list, the counts
   * and the export, and is labelled when a search or a link brings it up.
   */
  abandoned?: true;
}

/**
 * Unscoped orders oversight — merges marketplace `Order`s,
 * `LaundryBooking`s and `SnackOrder`s into one list/detail surface, same
 * "display-layer aggregation, not a new domain entity" status as
 * `client/lib/api/admin.ts`'s `AdminOrderSummary`. Refunds reuse
 * `OrdersService.refundOrder` (marketplace) or `WalletService`'s
 * row-locked ledger primitive directly (laundry) — never a raw balance
 * write. Snack orders have no linked `userId`/wallet (WhatsApp-origin,
 * see `SnackOrder`'s schema doc comment) so refunding one is rejected.
 */
const DEFAULT_ORDER_PAGE_SIZE = 25;

/**
 * How deep `?page=` may go. Each page reads `page × pageSize` rows from
 * *each* of the three sources (see `listUnified`), so an uncapped page
 * number is a way to ask for the whole platform's order history one query
 * string at a time — precisely what this pagination exists to prevent.
 * Search is how a specific old order gets found.
 */
const MAX_ORDER_PAGE = 40;

/**
 * Hard ceiling on a CSV export. Reached, the file is short and the admin
 * narrows the date range — which is recoverable. Unbounded, the request
 * is what takes the API down, which is not.
 */
export const EXPORT_ROW_CAP = 20000;

export interface PaginatedOrders {
  items: AdminOrderSummary[];
  page: number;
  pageSize: number;
  total: number;
}

/**
 * The non-terminal statuses per kind — an order/booking still owed
 * delivery, which is what the admin orders screen's "Live" tab means
 * (2026-09-16, owner: the ISB Mohali crochet pre-order push, hand-delivered
 * for now, needs an easy way to find what's still outstanding). Everything
 * else per kind is either not yet paid for (`pending_payment`, which is
 * not a live order either — nobody has anything to deliver yet) or terminal
 * (`delivered`/`cancelled`/`returned`).
 *
 * Kept next to `ORDER_STATUS_MAP`/`LAUNDRY_STATUS_MAP`/`SNACK_STATUS_MAP`
 * on purpose: a status added to one of those maps without a decision here
 * would otherwise silently vanish from or leak into "Live".
 */
const LIVE_MARKETPLACE_STATUSES: OrderStatus[] = ['placed', 'confirmed', 'packed', 'shipped'];
const LIVE_LAUNDRY_STATUSES: LaundryBookingStatus[] = [
  'scheduled',
  'picked_up',
  'in_progress',
  'out_for_delivery',
];
const LIVE_SNACK_STATUSES: SnackOrderStatus[] = ['received', 'accepted', 'out_for_delivery'];

/**
 * The search predicates, one per source table, matching the three fields
 * the admin list row actually shows: reference, customer, HomeKrafter.
 * `live` ANDs in the non-terminal-status filter above — composed as a
 * sibling key rather than nested, so `{}` (no search, no live filter)
 * still short-circuits to reading every row.
 *
 * `mode: 'insensitive'` throughout — an admin typing a customer's name in
 * lower case is the normal case, and a case-sensitive search that returns
 * nothing reads as "this order does not exist".
 */
function marketplaceSearchWhere(q?: string, live?: boolean, status?: OrderStatus): Prisma.OrderWhereInput {
  const contains = { contains: q, mode: 'insensitive' as const };
  return {
    // An order the buyer took back into their basket before paying
    // (`Order.abandonedAt`) is not an order: the dashboard, the kitchen's
    // queue and the buyer's own list all leave it out, and so does this
    // list, its `total` and the CSV export — or two admin screens would
    // disagree about how many orders there are. **A search is the
    // exception**: support looking for the reference a buyer quoted must be
    // able to find it (it is the only record that can trace a late
    // payment), and the row says what it is (`AdminOrderSummary.abandoned`).
    // Reaching one by id never goes through here (`listMarketplace`).
    ...(q ? {} : notAbandonedWhere),
    ...(q
      ? {
          OR: [
            { orderNumber: contains },
            { user: { name: contains } },
            { items: { some: { product: { vendor: { name: contains } } } } },
          ],
        }
      : {}),
    // One named status is narrower than "live" and wins over it.
    ...(status ? { status } : live ? { status: { in: LIVE_MARKETPLACE_STATUSES } } : {}),
  };
}

function laundrySearchWhere(q?: string, live?: boolean): Prisma.LaundryBookingWhereInput {
  const contains = { contains: q, mode: 'insensitive' as const };
  return {
    ...(q
      ? { OR: [{ bookingNumber: contains }, { user: { name: contains } }, { partner: { displayName: contains } }] }
      : {}),
    ...(live ? { status: { in: LIVE_LAUNDRY_STATUSES } } : {}),
  };
}

function snackSearchWhere(q?: string, live?: boolean): Prisma.SnackOrderWhereInput {
  const contains = { contains: q, mode: 'insensitive' as const };
  // A snack order's "reference" is its own id upper-cased, and its
  // customer name is stored on the row (there is no `User` — these arrive
  // over WhatsApp from someone who may never have signed in).
  return {
    ...(q ? { OR: [{ id: contains }, { customerName: contains }, { seller: { displayName: contains } }] } : {}),
    ...(live ? { status: { in: LIVE_SNACK_STATUSES } } : {}),
  };
}

@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    private readonly ordersService: OrdersService,
    private readonly idempotency: IdempotencyService,
    private readonly auditLog: AdminAuditLogService,
    private readonly orderNotifications: OrderNotificationsService,
  ) {}

  /**
   * One page of every order-shaped row on the platform, newest first.
   *
   * **Why each source is read `depth` deep and not fully.** This is a
   * union of three unrelated tables that only share a sort key, so there
   * is no single query to page. But any row in the newest `depth` rows
   * *globally* must also be in the newest `depth` rows of its own table —
   * a row cannot be 60th-newest overall while being 200th-newest within
   * its own source. Taking `depth` from each and merging is therefore
   * exactly correct, and reads at most `3 × depth` rows instead of three
   * whole tables. It used to read all three in full, with every relation,
   * on every visit to `/admin/orders`.
   *
   * The cost is that deep pages read proportionally more, which is why
   * `page` is capped: page 200 of an order list is not a thing anybody
   * needs, and search is the tool for finding one specific order.
   */
  async listUnified(query: ListAdminOrdersQueryDto = {}): Promise<PaginatedOrders> {
    const type = query.type;
    const page = Math.min(query.page ?? 1, MAX_ORDER_PAGE);
    const pageSize = query.pageSize ?? DEFAULT_ORDER_PAGE_SIZE;
    const q = query.q?.trim() || undefined;
    const live = query.live || undefined;
    const status = query.status;
    const depth = page * pageSize;

    // `status` is a marketplace order status; snack and laundry rows have
    // their own vocabularies, so naming one leaves them out.
    const wants = (kind: AdminOrderType) => (!type || type === kind) && (!status || kind === 'marketplace');

    const [marketplace, laundry, snack, total] = await Promise.all([
      wants('marketplace') ? this.listMarketplace(q, depth, undefined, undefined, live, status) : Promise.resolve([]),
      wants('laundry') ? this.listLaundry(q, depth, undefined, undefined, live) : Promise.resolve([]),
      wants('snack') ? this.listSnack(q, depth, undefined, undefined, live) : Promise.resolve([]),
      this.countUnified(type, q, live, status),
    ]);

    const merged = [...marketplace, ...laundry, ...snack].sort(
      (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime(),
    );

    const start = (page - 1) * pageSize;
    return { items: merged.slice(start, start + pageSize), page, pageSize, total };
  }

  /**
   * Every order since `since`, for the CSV export, capped.
   *
   * An export legitimately wants more than a page — that is what it is
   * for — but "more than a page" is not "however many there are". The cap
   * is the difference between a slow download and an admin clicking
   * Export on a platform with a year of orders and taking the API's
   * memory with it. `since` is applied in the query rather than by
   * filtering the result, which is what made the date range cost the same
   * as no date range at all.
   */
  async listForExport(since?: Date, cap = EXPORT_ROW_CAP): Promise<AdminOrderSummary[]> {
    const [marketplace, laundry, snack] = await Promise.all([
      this.listMarketplace(undefined, cap, since),
      this.listLaundry(undefined, cap, since),
      this.listSnack(undefined, cap, since),
    ]);
    return [...marketplace, ...laundry, ...snack]
      .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime())
      .slice(0, cap);
  }

  /**
   * The three counts, added up. Separate from the page read because a
   * count over an index is cheap and the alternative — inferring a total
   * from a page — cannot distinguish "the last page" from "as deep as we
   * looked".
   */
  private async countUnified(
    type: AdminOrderType | undefined,
    q?: string,
    live?: boolean,
    status?: OrderStatus,
  ): Promise<number> {
    const wants = (kind: AdminOrderType) => (!type || type === kind) && (!status || kind === 'marketplace');
    const [marketplace, laundry, snack] = await Promise.all([
      wants('marketplace')
        ? this.prisma.order.count({ where: marketplaceSearchWhere(q, live, status) })
        : Promise.resolve(0),
      wants('laundry')
        ? this.prisma.laundryBooking.count({ where: laundrySearchWhere(q, live) })
        : Promise.resolve(0),
      wants('snack') ? this.prisma.snackOrder.count({ where: snackSearchWhere(q, live) }) : Promise.resolve(0),
    ]);
    return marketplace + laundry + snack;
  }

  async getDetail(type: AdminOrderType, id: string) {
    if (type === 'marketplace') {
      const order = await this.prisma.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!order) throw new NotFoundException('Order not found');
      return mapOrder(order);
    }
    if (type === 'laundry') {
      const booking = await this.prisma.laundryBooking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
      if (!booking) throw new NotFoundException('Booking not found');
      return mapLaundryBooking(booking);
    }
    const snackOrder = await this.prisma.snackOrder.findUnique({ where: { id }, include: SNACK_ORDER_INCLUDE });
    if (!snackOrder) throw new NotFoundException('Snack order not found');
    return mapSnackOrder(snackOrder);
  }

  /**
   * One list row, by id — the header of `/admin/orders/[type]/[id]`.
   *
   * **Why this exists at all.** The client used to build this header by
   * fetching the *first page* of the unified list and finding the row in
   * it, the same "no by-id endpoint, resolve from the list" shortcut that
   * `/admin/catalog/[id]` was fixed out of in `8298b4b`. The list is
   * paginated at 25 per source, so any order older than the newest 25 of
   * its kind resolved to `undefined` and the detail screen rendered
   * "Order not found." — for an order the API itself returns happily. The
   * refund control lives on that screen, so the practical effect was that
   * an admin could not refund an order once 25 newer ones existed.
   *
   * It deliberately goes through the same `listX` builders rather than
   * mapping a row again here: a summary that disagreed with the list row
   * it was reached from would be worse than not having one.
   */
  async getSummary(type: AdminOrderType, id: string): Promise<AdminOrderSummary> {
    const rows =
      type === 'marketplace'
        ? await this.listMarketplace(undefined, 1, undefined, id)
        : type === 'laundry'
          ? await this.listLaundry(undefined, 1, undefined, id)
          : await this.listSnack(undefined, 1, undefined, id);

    const summary = rows[0];
    if (!summary) throw new NotFoundException('Order not found');
    // Shipped with the row so the client never carries its own copy of
    // the status tables. A client-side mirror is the `lib/geo.ts` trap:
    // two lists that must stay identical, drifting silently the first
    // time only one is edited.
    return { ...summary, statusOptions: summary.abandoned ? [] : statusOptionsFor(type) };
  }

  async refund(adminUserId: string, type: AdminOrderType, id: string, idempotencyKey?: string) {
    if (type === 'marketplace') {
      const result = await this.ordersService.refundOrder(adminUserId, id, idempotencyKey);
      await this.auditLog.log({
        actorId: adminUserId,
        action: 'order.refund',
        targetType: 'Order',
        targetId: id,
      });
      return result;
    }

    if (type === 'laundry') {
      const result = await this.idempotency.run(adminUserId, 'admin.laundry.refund', idempotencyKey, async (tx) => {
        const booking = await tx.laundryBooking.findUnique({ where: { id } });
        if (!booking) throw new NotFoundException('Booking not found');

        // No `refundStatus` field on `LaundryBooking` (unlike `Order`) —
        // idempotent-by-content instead: a prior refund credit for this
        // exact booking already exists on the ledger, so a repeat call
        // (with or without a key) is a no-op read, never a double-credit.
        const alreadyRefunded = await tx.walletTransaction.findFirst({
          where: { refType: 'laundryBooking', refId: booking.id, category: 'refund' },
        });
        if (!alreadyRefunded) {
          const wallet = await this.walletService.getOrCreateWalletTx(tx, booking.userId);
          await this.walletService.postLedgerEntryTx(tx, {
            walletId: wallet.id,
            direction: 'credit',
            category: 'refund',
            amount: Number(booking.estimatedTotal),
            title: `Refund — Booking #${booking.bookingNumber}`,
            refType: 'laundryBooking',
            refId: booking.id,
          });
        }

        const updated = await tx.laundryBooking.findUniqueOrThrow({ where: { id }, include: BOOKING_INCLUDE });
        return mapLaundryBooking(updated);
      });

      await this.auditLog.log({
        actorId: adminUserId,
        action: 'order.refund',
        targetType: 'LaundryBooking',
        targetId: id,
      });
      return result;
    }

    throw new BadRequestException(
      'Snack orders have no linked wallet to refund — they are WhatsApp-origin orders with no registered Homekrafted account',
    );
  }

  /**
   * Record a corrected status on an order an operator can see is wrong.
   *
   * Four guards, each of which existed as a live defect until M27 and
   * none of which is obvious from reading the happy path:
   *
   * - **Money-moving statuses are refused** (`OVERRIDE_FORBIDDEN`). This
   *   endpoint writes a status; it does not refund, restock or reverse
   *   cashback.
   * - **The write is a compare-and-set against the status just read**,
   *   an `updateMany({ where: { id, status } })` checked for `count === 1`
   *   (the `AdminRidersService` shape) — not only the optional
   *   `expectedStatus` pre-check, which closes the gap between reading a
   *   stale option list and clicking, but leaves open the shorter gap
   *   between this handler's own read and its own write. Two admins
   *   racing the same order would otherwise both pass the read and both
   *   write and notify the buyer, last one winning silently.
   * - **Re-selecting the current status is a no-op**, not a second
   *   notification. `cancelOrder` has always had this guard; this did not,
   *   so a double-click told the buyer twice.
   * - **`deliveredAt` is stamped once.** Re-applying `delivered` used to
   *   move it, silently restarting the seven-day return window on an
   *   order that had already nearly run it out.
   */
  async overrideStatus(
    adminUserId: string,
    type: AdminOrderType,
    id: string,
    status: string,
    expectedStatus?: string,
  ) {
    const forbidden = OVERRIDE_FORBIDDEN[type][status];
    if (forbidden) throw new BadRequestException(forbidden);

    if (type === 'marketplace') {
      const dbStatus = ORDER_STATUS_MAP[status];
      if (!dbStatus) throw new BadRequestException(`Invalid marketplace order status "${status}"`);
      const existing = await this.prisma.order.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Order not found');
      // Taken back into the basket before paying: cancelled, restocked, its
      // kitchen told to stop, and `abandonedAt` set. Moving it to a live
      // status would leave that marker on a `placed` order — one the buyer's
      // list, the kitchen's queue and every dashboard then leave out, that
      // stock is not re-decremented for, and that a later `delivered` would
      // still pay out. There is no status to correct on an order that never
      // happened; if the buyer did pay it afterwards, that money is already
      // in their wallet.
      if (existing.abandonedAt) throw new ConflictException(ABANDONED_ORDER_OVERRIDE_MESSAGE);
      this.assertExpectedStatus(existing.status, expectedStatus, ORDER_STATUS_MAP);
      if (existing.status === dbStatus) return mapOrder(await this.reloadOrder(id));

      // The write itself is the compare-and-set, the same shape
      // `AdminRidersService`'s status transitions use: `where` re-checks
      // `status` at write time, not only in the `findUnique` above, so two
      // admins racing the same order cannot both succeed and both notify
      // the buyer — the second one's `count` comes back 0.
      const result = await this.prisma.order.updateMany({
        where: { id, status: existing.status },
        data: {
          status: dbStatus,
          // An admin override is the other way an order reaches
          // `delivered`, so it stamps `deliveredAt` too — otherwise the
          // return window would silently fall back to `placedAt`. Only if
          // it is not already set: re-applying `delivered` must not hand
          // the buyer a fresh seven days.
          ...(dbStatus === 'delivered' && !existing.deliveredAt ? { deliveredAt: new Date() } : {}),
        },
      });
      if (result.count !== 1) {
        throw new ConflictException('This order changed while you were looking at it. Reload and try again.');
      }
      const updated = await this.reloadOrder(id);
      await this.logStatusOverride(adminUserId, 'Order', id, status, existing.status);

      // An admin override is a real status change, so it owes the buyer
      // the same message the HomeKrafter's own advance would have sent.
      // A support agent fixing a stuck order should not leave the customer
      // less informed than the normal path would have.
      void this.orderNotifications.notifyBuyerOfStatus(id, dbStatus);
      void this.orderNotifications.notifyHomeKraftersOfStatus(id, dbStatus);

      return mapOrder(updated);
    }

    if (type === 'laundry') {
      const dbStatus = LAUNDRY_STATUS_MAP[status];
      if (!dbStatus) throw new BadRequestException(`Invalid laundry booking status "${status}"`);
      const existing = await this.prisma.laundryBooking.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Booking not found');
      this.assertExpectedStatus(existing.status, expectedStatus, LAUNDRY_STATUS_MAP);
      if (existing.status === dbStatus) {
        return mapLaundryBooking(
          await this.prisma.laundryBooking.findUniqueOrThrow({
            where: { id },
            include: BOOKING_INCLUDE,
          }),
        );
      }
      const result = await this.prisma.laundryBooking.updateMany({
        where: { id, status: existing.status },
        data: { status: dbStatus },
      });
      if (result.count !== 1) {
        throw new ConflictException('This booking changed while you were looking at it. Reload and try again.');
      }
      const updated = await this.prisma.laundryBooking.findUniqueOrThrow({ where: { id }, include: BOOKING_INCLUDE });
      await this.logStatusOverride(adminUserId, 'LaundryBooking', id, status, existing.status);
      return mapLaundryBooking(updated);
    }

    const dbStatus = SNACK_STATUS_MAP[status];
    if (!dbStatus) throw new BadRequestException(`Invalid snack order status "${status}"`);
    const existing = await this.prisma.snackOrder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Snack order not found');
    this.assertExpectedStatus(existing.status, expectedStatus, SNACK_STATUS_MAP);
    if (existing.status === dbStatus) {
      return mapSnackOrder(
        await this.prisma.snackOrder.findUniqueOrThrow({
          where: { id },
          include: SNACK_ORDER_INCLUDE,
        }),
      );
    }
    const result = await this.prisma.snackOrder.updateMany({
      where: { id, status: existing.status },
      data: { status: dbStatus },
    });
    if (result.count !== 1) {
      throw new ConflictException('This order changed while you were looking at it. Reload and try again.');
    }
    const updated = await this.prisma.snackOrder.findUniqueOrThrow({ where: { id }, include: SNACK_ORDER_INCLUDE });
    await this.logStatusOverride(adminUserId, 'SnackOrder', id, status, existing.status);
    return mapSnackOrder(updated);
  }

  private reloadOrder(id: string) {
    return this.prisma.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
  }

  /**
   * Compare-and-set against what the operator's screen was showing.
   *
   * Optional so existing callers (and the native apps, when they get
   * here) keep working; when supplied, a mismatch is a 409 rather than a
   * silent overwrite of whatever the other admin just did.
   */
  private assertExpectedStatus(
    currentDbStatus: string,
    expectedStatus: string | undefined,
    map: Record<string, string>,
  ): void {
    if (!expectedStatus) return;
    const expectedDb = map[expectedStatus];
    if (!expectedDb) {
      throw new BadRequestException(`Invalid expected status "${expectedStatus}"`);
    }
    if (expectedDb !== currentDbStatus) {
      throw new ConflictException(
        'This order changed while you were looking at it. Reload and try again.',
      );
    }
  }

  /**
   * Name the pickup spot on a campus order, and tell the buyer
   * (2026-09-17, owner).
   *
   * Checkout stopped asking the buyer where on campus to hand it over —
   * the spot depends on who is carrying the parcel and what is open, and
   * neither is knowable while they are paying. It promises a message
   * instead, and this route is what keeps the promise: it writes
   * `Order.pickupSpot` and notifies the buyer through the ordinary
   * `order` category, where **email is on by default**
   * (`defaultChannelsFor`).
   *
   * Three rules:
   *
   * - **Campus orders only.** A standard order has a street address and
   *   nothing to collect from, so storing a pickup spot on one would be a
   *   message nobody is ever sent. Refused, naming why.
   * - **Re-sending is allowed on purpose.** A spot changes — a gate
   *   closes, a rider is rerouted — and the buyer needs the newer one.
   *   Each write notifies, because a silent correction is worse than a
   *   second message.
   * - **Audited**, like every other admin write on this screen: this one
   *   sends mail to a customer in Homekrafted's voice.
   */
  async setPickupSpot(adminUserId: string, id: string, message: string) {
    const existing = await this.prisma.order.findUnique({
      where: { id },
      select: { id: true, deliveryMode: true, pickupSpot: true },
    });
    if (!existing) throw new NotFoundException('Order not found');
    if (!isCampusDelivery(existing.deliveryMode)) {
      throw new BadRequestException(
        'This order is not an ISB campus delivery — there is no pickup spot to send.',
      );
    }

    await this.prisma.order.update({ where: { id }, data: { pickupSpot: message } });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'order.set_pickup_spot',
      targetType: 'Order',
      targetId: id,
      // Both sides, the same way a status override records them: "what
      // did they change it from" is the question a dispute asks.
      metadata: { before: existing.pickupSpot ?? null, after: message },
    });

    // `void`, like every other notification on this service: a message
    // that fails to send must not roll back the spot an operator just
    // recorded (M18's rule).
    void this.orderNotifications.notifyBuyerOfPickupSpot(id);

    return mapOrder(await this.reloadOrder(id));
  }

  private async logStatusOverride(
    adminUserId: string,
    targetType: string,
    targetId: string,
    status: string,
    previousStatus: string,
  ): Promise<void> {
    await this.auditLog.log({
      actorId: adminUserId,
      action: 'order.status_override',
      targetType,
      targetId,
      // Both sides recorded: "who set this to delivered" is answerable
      // from the status alone, but "what did they change it from" is the
      // question a dispute actually asks.
      metadata: { status, previousStatus },
    });
  }

  // -----------------------------------------------------------------
  // Per-kind summary builders — each batches its own name lookups
  // (vendor/partner/seller/customer) rather than N+1 querying per row.
  // -----------------------------------------------------------------

  private async listMarketplace(
    q: string | undefined,
    depth: number,
    since?: Date,
    onlyId?: string,
    live?: boolean,
    status?: OrderStatus,
  ): Promise<AdminOrderSummary[]> {
    const orders = await this.prisma.order.findMany({
      where: {
        // By id is `getSummary`'s read, the header of an order somebody
        // already opened: an abandoned order must still resolve there, so
        // the list's exclusion is not applied to it.
        ...(onlyId ? { id: onlyId } : marketplaceSearchWhere(q, live, status)),
        ...(since ? { placedAt: { gte: since } } : {}),
      },
      include: ORDER_INCLUDE,
      orderBy: { placedAt: 'desc' },
      take: depth,
    });
    if (orders.length === 0) return [];

    const userIds = [...new Set(orders.map((o) => o.userId))];
    const productIds = [...new Set(orders.flatMap((o) => o.items.map((i) => i.productId).filter((x): x is string => !!x)))];

    const [users, products] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
      productIds.length
        ? this.prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, vendor: { select: { name: true } } },
          })
        : Promise.resolve([]),
    ]);
    const userNameById = new Map(users.map((u) => [u.id, u.name]));
    const vendorNameByProductId = new Map(products.map((p) => [p.id, p.vendor.name]));

    return orders.map((order) => {
      const vendorNames = new Set<string>();
      for (const item of order.items) {
        if (item.productId) {
          const name = vendorNameByProductId.get(item.productId);
          if (name) vendorNames.add(name);
        }
      }
      return {
        id: `marketplace:${order.id}`,
        type: 'marketplace' as const,
        reference: order.orderNumber,
        customerName: userNameById.get(order.userId) ?? 'Unknown customer',
        customerUserId: order.userId,
        sellerNames: vendorNames.size > 0 ? Array.from(vendorNames) : ['—'],
        status: mapOrder(order).status,
        total: Number(order.total),
        placedAt: order.placedAt.toISOString(),
        ...(order.abandonedAt ? { abandoned: true as const } : {}),
      };
    });
  }

  private async listLaundry(
    q: string | undefined,
    depth: number,
    since?: Date,
    onlyId?: string,
    live?: boolean,
  ): Promise<AdminOrderSummary[]> {
    const bookings = await this.prisma.laundryBooking.findMany({
      where: {
        ...laundrySearchWhere(q, live),
        ...(since ? { createdAt: { gte: since } } : {}),
        ...(onlyId ? { id: onlyId } : {}),
      },
      include: BOOKING_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: depth,
    });
    if (bookings.length === 0) return [];

    const userIds = [...new Set(bookings.map((b) => b.userId))];
    const partnerIds = [...new Set(bookings.map((b) => b.partnerId).filter((x): x is string => !!x))];

    const [users, partners] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
      partnerIds.length
        ? this.prisma.seller.findMany({ where: { id: { in: partnerIds } }, select: { id: true, displayName: true } })
        : Promise.resolve([]),
    ]);
    const userNameById = new Map(users.map((u) => [u.id, u.name]));
    const partnerNameById = new Map(partners.map((p) => [p.id, p.displayName]));

    return bookings.map((booking) => ({
      id: `laundry:${booking.id}`,
      type: 'laundry' as const,
      reference: booking.bookingNumber,
      customerName: userNameById.get(booking.userId) ?? 'Unknown customer',
      customerUserId: booking.userId,
      sellerNames: [booking.partnerId ? (partnerNameById.get(booking.partnerId) ?? 'Unassigned') : 'Unassigned'],
      status: mapLaundryBooking(booking).status,
      total: Number(booking.estimatedTotal),
      placedAt: booking.createdAt.toISOString(),
    }));
  }

  private async listSnack(
    q: string | undefined,
    depth: number,
    since?: Date,
    onlyId?: string,
    live?: boolean,
  ): Promise<AdminOrderSummary[]> {
    const orders = await this.prisma.snackOrder.findMany({
      where: {
        ...snackSearchWhere(q, live),
        ...(since ? { createdAt: { gte: since } } : {}),
        ...(onlyId ? { id: onlyId } : {}),
      },
      include: SNACK_ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: depth,
    });
    if (orders.length === 0) return [];

    const sellerIds = [...new Set(orders.map((o) => o.sellerId))];
    const sellers = await this.prisma.seller.findMany({ where: { id: { in: sellerIds } }, select: { id: true, displayName: true } });
    const sellerNameById = new Map(sellers.map((s) => [s.id, s.displayName]));

    return orders.map((order) => ({
      id: `snack:${order.id}`,
      type: 'snack' as const,
      reference: order.id.toUpperCase(),
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      sellerNames: [sellerNameById.get(order.sellerId) ?? 'Unknown seller'],
      status: mapSnackOrder(order).status,
      total: Number(order.total),
      placedAt: order.createdAt.toISOString(),
    }));
  }
}
