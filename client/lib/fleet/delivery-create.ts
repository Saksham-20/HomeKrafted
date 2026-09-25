import type { AdminOrderLookupRow, CreateDeliveryInput, KitchenCandidate } from "@/lib/types/rider-fleet";

/**
 * The pure half of "create a delivery from an order".
 *
 * **The route takes the number an operator has.** Round 1 had to turn an
 * order reference into an internal `orderId` and a kitchen's name into a
 * `vendorId` before it could call `POST /admin/deliveries`, and to hold one
 * rule itself because the server had none (an order that is cancelled or
 * unpaid must not be despatched). Since round 2 (contract S-5) the server takes
 * `{ orderNumber }`, picks the kitchen when the order has exactly one, refuses
 * an order that is not live with its own sentence, and answers a 400 that
 * names the kitchens when there is more than one — so this file holds only
 * what is left: tidying what was typed, building the request, and — for the
 * one case where the server needs a kitchen chosen — turning the order's
 * kitchen *names* into ids.
 *
 * **Nothing here decides anything the server does not decide again.** Every
 * refusal is shown as the server wrote it.
 */

/**
 * What was typed, ready to send: whitespace removed, and an `HK` reference in
 * capitals (order numbers are `HK` and a sequence number, and "hk2042" is the
 * same order). Anything else is sent as typed, minus the padding, and the
 * server says whether it is an order.
 */
export function normaliseOrderNumber(typed: string): string {
  const compact = typed.replace(/\s+/g, "");
  return /^hk\d+$/i.test(compact) ? compact.toUpperCase() : compact;
}

/** `null` when there is something to send, otherwise the sentence saying what to type. */
export function orderNumberProblem(typed: string): string | null {
  return normaliseOrderNumber(typed) === "" ? "Type an order number, like HK2042." : null;
}

/** The request body: the order number, and a kitchen only once one has been chosen. */
export function createRequest(typed: string, vendorId?: string): CreateDeliveryInput {
  const orderNumber = normaliseOrderNumber(typed);
  return vendorId ? { orderNumber, vendorId } : { orderNumber };
}

/**
 * Whether a refusal *may* be the "this order has more than one kitchen" 400
 * — which is the one the screen can act on, by asking which kitchen. It is a
 * 400 to a request that named no kitchen. **It is only "may"**: the sentence
 * is the server's and is not parsed (a wording change would silently turn the
 * picker off), so the screen confirms by looking the order's kitchens up and
 * offers the choice only when there really are several.
 */
export function mayNeedKitchenChoice(status: number | undefined, vendorSent: boolean): boolean {
  return status === 400 && !vendorSent;
}

function normalise(reference: string): string {
  return reference.trim().toLowerCase();
}

/**
 * The one order whose reference *is* what was typed. The order search also
 * matches customer and kitchen names, so "HK20" returns HK2042 and a customer
 * called Hkumar — only an exact reference is acted on. Case and spaces around
 * it do not matter.
 */
export function matchOrderReference(rows: AdminOrderLookupRow[], typed: string): AdminOrderLookupRow | undefined {
  const wanted = normalise(typed);
  if (wanted === "") return undefined;
  return rows.find((row) => normalise(row.reference) === wanted);
}

/**
 * The kitchens an order's `sellerNames` could mean. The order list carries
 * names, not ids, so each name is matched (exactly, ignoring case) against
 * what the vendor search returned; two kitchens may share a name on purpose
 * (M60), in which case both are offered and the `location` tells them apart.
 * Deduplicated by id, in the order the names appear.
 */
export function kitchenCandidates(sellerNames: string[], found: KitchenCandidate[]): KitchenCandidate[] {
  const seen = new Set<string>();
  const out: KitchenCandidate[] = [];
  for (const name of sellerNames) {
    for (const candidate of found) {
      if (normalise(candidate.name) !== normalise(name) || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      out.push(candidate);
    }
  }
  return out;
}

/** "Sweet Tooth" alone when the name is unique among the candidates; "Sweet Tooth — Sector 35, Chandigarh" when it is not. */
export function kitchenLabel(candidate: KitchenCandidate, all: KitchenCandidate[]): string {
  const sameName = all.filter((other) => normalise(other.name) === normalise(candidate.name));
  return sameName.length > 1 && candidate.location ? `${candidate.name} — ${candidate.location}` : candidate.name;
}
