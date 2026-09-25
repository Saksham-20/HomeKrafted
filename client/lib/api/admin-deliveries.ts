import type {
  AdminDeliveriesPage,
  AdminDeliveryDetail,
  AdminOrderLookupRow,
  AdminRiderPickerPage,
  CreateDeliveryInput,
  DeliveryGroup,
  DeliveryJobStatus,
  KitchenCandidate,
  OverrideDeliveryInput,
} from "@/lib/types/rider-fleet";
import { ApiError, http, isMockMode } from "./http";

/**
 * Deliveries (R4 web) — `/admin/deliveries*`, plus the three reads the
 * "create a delivery from an order" form and the reassign picker need.
 *
 * **Mock mode has no deliveries and this file does not invent any.** Reads
 * answer empty (or `undefined` for "no such delivery"); writes are refused
 * with a 501. The screens check `isMockMode()` up front and say they need the
 * live API.
 *
 * **Writes reject with the server's sentence.** A refusal here is the only
 * thing telling an operator why a delivery could not be reassigned or closed
 * ("This delivery is "delivered" and can no longer be reassigned."), so none
 * of these turns a rejection into a resolved promise (M36,
 * `silent-failure.spec.ts`).
 *
 * **None of these takes an `Idempotency-Key`.** They are not money moves, and
 * each is one guarded `updateMany where status = from` on the server, so a
 * double click is a 409 sentence rather than a second effect.
 */

const MOCK_MESSAGE = "Deliveries need the live API. The mock data has no riders, zones or deliveries.";

function mockUnsupported(): never {
  throw new ApiError(501, "MOCK_UNSUPPORTED", MOCK_MESSAGE);
}

export interface ListDeliveriesParams {
  /**
   * One queue group (round-2 contract S-5) — **wins over `status`** on the
   * server, and is how a filter that spans several statuses is one request.
   */
  group?: DeliveryGroup;
  /** One status only. Absent (with no group) = every status. */
  status?: DeliveryJobStatus;
  page?: number;
  /** The server's own `@Max` is 100. */
  pageSize?: number;
}

export async function listDeliveries(params: ListDeliveriesParams = {}): Promise<AdminDeliveriesPage> {
  if (isMockMode()) {
    return {
      items: [],
      page: 1,
      pageSize: params.pageSize ?? 50,
      total: 0,
      summary: { needsHand: 0, active: 0, delivered: 0, cancelled: 0 },
    };
  }
  return http.get<AdminDeliveriesPage>("/admin/deliveries", {
    query: { group: params.group, status: params.status, page: params.page, pageSize: params.pageSize },
  });
}

/** `undefined` for "no such delivery" (404); anything else — a 403, a 5xx, a dropped connection — throws, so a broken API never reads as "not found". */
export async function getDelivery(id: string): Promise<AdminDeliveryDetail | undefined> {
  if (isMockMode()) return undefined;
  try {
    return await http.get<AdminDeliveryDetail>(`/admin/deliveries/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

/**
 * `POST /admin/deliveries` — manual despatch of one kitchen's parcel of one
 * order (scope `orders`, not `riders`).
 *
 * **The order is named by the number an operator has** (`orderNumber`,
 * HK2042) or by its internal id; `vendorId` may be left out when the order
 * has exactly one kitchen, and the server otherwise answers a 400 naming the
 * kitchens (S-5). It also refuses an order that is not live — cancelled,
 * unpaid, delivered, returned — with a sentence. Both sentences are the whole
 * of what says what to do next, so they reach the screen as written.
 *
 * Answers **one detail per address** the kitchen's lines go to, and answers
 * the *existing* job when one is already there and still live (the
 * `(order, kitchen, address)` unique key) — so a caller must not say
 * "created". **A parcel keeps a single delivery job for good**: when the
 * existing job has ended (delivered, failed, cancelled or returned) the route
 * answers a 409 instead — "Delivery HKD-… for this parcel already ended as
 * "cancelled"…" (`dispatch-guards.ts#endedJobSentence`) — and creates nothing,
 * so a cancelled delivery is never brought back by asking again.
 */
export async function createDelivery(input: CreateDeliveryInput): Promise<AdminDeliveryDetail[]> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminDeliveryDetail[]>("/admin/deliveries", input);
}

/**
 * `POST /admin/deliveries/:id/reassign`. With a `riderId`, direct-assigns that
 * approved rider (the job becomes `accepted`, no offer is made); without one,
 * withdraws any live offer and returns the job to `unassigned` for the
 * dispatcher to offer again.
 */
export async function reassignDelivery(id: string, riderId?: string): Promise<AdminDeliveryDetail> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminDeliveryDetail>(
    `/admin/deliveries/${encodeURIComponent(id)}/reassign`,
    riderId ? { riderId } : {},
  );
}

export async function cancelDelivery(id: string, reason: string): Promise<AdminDeliveryDetail> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminDeliveryDetail>(`/admin/deliveries/${encodeURIComponent(id)}/cancel`, { reason });
}

/**
 * `POST /admin/deliveries/:id/override-deliver` — delivered without the buyer's
 * code. Closes the order when it was the last parcel.
 *
 * **`cashCollected` is the answer to "did the rider take the cash?"** (R4 round
 * 4). The server *requires* it — a 400 naming the amount — when the delivery
 * has a cash-on-delivery amount and a rider; `true` writes the rider's
 * `cod_collected` ledger row (the delivery's own amount, in the same step as
 * the flip) and `false` writes nothing. **`undefined` leaves the key out and
 * `false` is sent**: they are different answers, and a truthiness test here
 * ("`cashCollected ? { … }`") would turn "no cash was collected" into "nobody
 * was asked" — which the server refuses on exactly the deliveries where it
 * matters. The caller asks only where `needsCashAnswer` says to
 * (`lib/fleet/delivery-override.ts`).
 */
export async function markDeliveryDelivered(
  id: string,
  reason: string,
  cashCollected?: boolean,
): Promise<AdminDeliveryDetail> {
  if (isMockMode()) return mockUnsupported();
  const body: OverrideDeliveryInput = cashCollected === undefined ? { reason } : { reason, cashCollected };
  return http.post<AdminDeliveryDetail>(`/admin/deliveries/${encodeURIComponent(id)}/override-deliver`, body);
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

/**
 * The approved riders a delivery can be handed to — `GET /admin/riders?status=approved`.
 * **One page of at most 100.** With no `q` that is the first hundred by the
 * server's order, which the picker filters in the browser and says so when
 * `total` is bigger. With `q` (a name, phone or id prefix — 2 to 80 characters,
 * built by `searchTerm()`) it is the hundred best matches among **all** the
 * approved riders, so a fleet of more than a hundred is still searchable. The
 * status stays `approved`: a delivery can only be handed to one.
 */
export async function listApprovedRiders(
  options: { q?: string; signal?: AbortSignal } = {},
): Promise<AdminRiderPickerPage> {
  if (isMockMode()) return { items: [], page: 1, pageSize: 100, total: 0 };
  return http.get<AdminRiderPickerPage>("/admin/riders", {
    query: { status: "approved", pageSize: 100, ...(options.q ? { q: options.q } : {}) },
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

/**
 * Marketplace orders matching a reference (`GET /admin/orders?type=marketplace&q=`).
 * `q` also matches customer and kitchen names, so the caller narrows to the
 * exact reference itself. **Used only after the server has said an order has
 * several kitchens**, to learn their ids for the picker — the create route
 * itself takes the order number.
 */
export async function searchMarketplaceOrders(q: string): Promise<AdminOrderLookupRow[]> {
  if (isMockMode()) return [];
  const page = await http.get<{ items: AdminOrderLookupRow[] }>("/admin/orders", {
    query: { type: "marketplace", q, pageSize: 10 },
  });
  return page.items;
}

/** Kitchens whose name matches (`GET /vendors?q=`, public, at most 60). The caller keeps the exact-name matches. */
export async function findVendorsByName(name: string): Promise<KitchenCandidate[]> {
  if (isMockMode()) return [];
  const vendors = await http.get<Array<{ id: string; name: string; slug: string; location?: string }>>("/vendors", {
    auth: false,
    query: { q: name },
  });
  return vendors.map((vendor) => ({
    id: vendor.id,
    name: vendor.name,
    slug: vendor.slug,
    location: vendor.location ?? "",
  }));
}
