import { ConflictException } from '@nestjs/common';

/**
 * "Taking a break" (2026-12-13) — Etsy's vacation mode, for a HomeKrafter who
 * is away or full up. `Vendor.onBreakUntil` is the day the shop is back,
 * **exclusive**; nothing expires it, so every read compares it with `now`
 * (the M12 rule: take `now`, never read the clock inside).
 *
 * Enforced on the server — adding to a basket and placing an order — because
 * the API is also the app's and anybody's with a token. Listings stay
 * browsable and say when the shop is back.
 */
export const SHOP_ON_BREAK = 'SHOP_ON_BREAK';

export function isOnBreak(vendor: { onBreakUntil: Date | null }, now: Date): boolean {
  return vendor.onBreakUntil !== null && vendor.onBreakUntil.getTime() > now.getTime();
}

/** A 409 with a code, the `FOOD_COMING_SOON` shape, and a sentence a client can show as-is. */
export function shopOnBreak(vendorName: string, until: Date): ConflictException {
  const day = until.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  return new ConflictException({
    code: SHOP_ON_BREAK,
    message: `${vendorName} is taking a break and is back on ${day}. You can order from them then.`,
  });
}
