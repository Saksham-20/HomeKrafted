/**
 * Kitchen-diary copy — what the site says while it is thinking (M28).
 *
 * The brand review's objection to "Loading…" was not that it is ugly but
 * that it is *anonymous*: it is the same word a bank or a bug tracker
 * shows, on a site whose whole argument is that a particular person is
 * making a particular thing. These lines are the small, cheap place to
 * sound like the product.
 *
 * **Nothing here is random, and that is a correctness requirement, not a
 * preference.** A `Math.random()` pick during render makes the server and
 * the browser choose different strings, which is React #418 — the exact
 * hydration failure `CLAUDE.md` records from M12, and the reason
 * `lib/occasions.ts` never reads the clock either. `kitchenLoading()`
 * hashes a **stable surface key** instead, so a given screen shows the
 * same line every time on both sides of the wire, while different screens
 * across the app still differ. If you ever want a line to rotate over
 * time, do it in an effect after mount, never during render.
 *
 * Keep the sets honest: a loading message may be warm, but it must not
 * describe something that is not happening. "Sending your order to the maker"
 * is true at checkout. "Anjali started her tempering at 6:40 AM" would be
 * a fabricated event, and there is no data behind it.
 */

/** General page/route loads. */
export const GENERAL_LOADING = [
  "Washing hands before we begin…",
  "Letting the dough rest…",
  "Getting the shop ready…",
  "Checking today's dabbas…",
] as const;

/** Food-only page/route loads (e.g. /shop). */
export const FOOD_LOADING = [
  "Checking today's dabbas…",
  "Getting the home kitchens ready…",
  "Checking what's cooking today…",
] as const;

/** Gift-only page/route loads (e.g. /gifts, /hamper). */
export const GIFT_LOADING = [
  "Getting the makers' shelves ready…",
  "Unwrapping today's handmade pieces…",
] as const;

/** Placing an order — the wait while the order is written down. */
export const CHECKOUT_LOADING = [
  "Sending your order to the HomeKrafter…",
  "Confirming your order…",
] as const;

/** Placing a food order. */
export const CHECKOUT_FOOD_LOADING = [
  "Sending your order to the kitchen…",
  "Confirming your food order…",
] as const;

/** Placing a handcrafted gift or hamper order. */
export const CHECKOUT_GIFT_LOADING = [
  "Sending your order to the maker…",
  "Confirming your gift order…",
] as const;

/** Wallet: top-ups, balance reads, anything counting money. */
export const WALLET_LOADING = ["Counting it out, like change in a steel dabba…"] as const;

/** The HomeKrafter portal — a maker looking at their own screens. */
export const MAKER_LOADING = [
  "Loading your shop…",
  "Getting your shop up to date…",
] as const;

/**
 * The admin panel gets plain language on purpose.
 *
 * An operator is usually here because something is wrong, and a moderation
 * queue that says "letting the dough rest" while a HomeKrafter waits to be
 * approved is the tone of a product that is not taking the job seriously.
 * Brand voice is for the people being served, not the people working.
 */
export const ADMIN_LOADING = ["Loading…"] as const;

/**
 * Deterministic index from a surface key — a small FNV-1a.
 *
 * Not for security, only for a stable spread: the same key always lands on
 * the same line, so server and client agree, and neighbouring keys do not
 * clump the way `key.length % n` would.
 */
function hashKey(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Pick a line for a surface.
 *
 * `key` should be something stable and descriptive of the screen —
 * `"seller/listings"`, `"account/orders"`. It is the seed, so changing it
 * changes the line; that is fine, it just must not change *between
 * renders of the same screen*.
 */
export function kitchenLoading(
  key: string,
  set: readonly string[] = GENERAL_LOADING,
): string {
  if (set.length === 0) return "Loading…";
  return set[hashKey(key) % set.length];
}

/**
 * Buyer-facing order stages — a kitchen diary, not a logistics tracker.
 *
 * These are **display labels over the existing `OrderStatus` union**; no
 * state was added, renamed or reordered. The states are domain values that
 * the server writes, the seller portal advances and `docs/API.md`
 * documents, and rewording them in the database to sound nicer would be a
 * migration in exchange for nothing.
 *
 * **Every line has to be true of a candle as well as a curry.** This
 * platform sells food *and* craft (M20), and the same pipeline carries
 * both — so "on the stove now", which the brand brief suggested, is wrong
 * for half the catalogue and would read as a bug to anyone who ordered a
 * ceramic mug. "Being made now" says the same thing and survives the
 * difference.
 */
export const ORDER_STAGE_LABEL = {
  placed: "Order received",
  confirmed: "Being made now",
  packed: "Packed with care",
  shipped: "On its way",
  delivered: "Delivered",
} as const;

/** Food-specific order stages when every line in the order is food. */
export const ORDER_STAGE_LABEL_FOOD = {
  placed: "Order received",
  confirmed: "Being cooked fresh",
  packed: "Cooked & packed",
  shipped: "On its way",
  delivered: "Delivered",
} as const;

/** Gift-specific order stages when every line in the order is a craft or hamper. */
export const ORDER_STAGE_LABEL_CRAFT = {
  placed: "Order received",
  confirmed: "Being made now",
  packed: "Packed with care",
  shipped: "On its way",
  delivered: "Delivered",
} as const;

export type CopyKind = "food" | "craft";

/** Checkout wait line tailored to food vs gifts when known. */
export function checkoutLoadingForKind(kind?: CopyKind): string {
  const set =
    kind === "food"
      ? CHECKOUT_FOOD_LOADING
      : kind === "craft"
        ? CHECKOUT_GIFT_LOADING
        : CHECKOUT_LOADING;
  return kitchenLoading("checkout", set);
}

/**
 * Derive `"food"` or `"craft"` when a collection of items is homogeneous;
 * returns `undefined` when mixed or unknown so callers stay neutral.
 */
export function deriveItemsKind(
  items: ReadonlyArray<{ kind?: CopyKind; isHamper?: boolean; hamperId?: string }>,
): CopyKind | undefined {
  if (items.length === 0) return undefined;
  if (items.every((item) => Boolean(item.isHamper || item.hamperId) || item.kind === "craft")) {
    return "craft";
  }
  if (items.every((item) => !item.isHamper && !item.hamperId && item.kind === "food")) {
    return "food";
  }
  return undefined;
}

/**
 * Map neutral `ORDER_STAGE_LABEL` steps to food-specific or gift-specific
 * stage labels when the order's kind is known.
 */
export function localizeOrderSteps<T extends { label: string; done: boolean; current?: boolean }>(
  steps: readonly T[],
  kind?: CopyKind,
): T[] {
  if (!kind) return [...steps];
  const labels = kind === "food" ? ORDER_STAGE_LABEL_FOOD : ORDER_STAGE_LABEL_CRAFT;
  return steps.map((step) => {
    if (step.label === ORDER_STAGE_LABEL.confirmed) return { ...step, label: labels.confirmed };
    if (step.label === ORDER_STAGE_LABEL.packed) return { ...step, label: labels.packed };
    return step;
  });
}
