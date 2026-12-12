/**
 * One check, run once at boot, on the engine feature the whole price
 * column depends on.
 *
 * `client/lib/format/currency.ts` builds `new Intl.NumberFormat("en-IN",
 * …)` **at module scope**, and it is imported by everything that renders
 * a rupee amount. On an engine without full ICU that produces
 * `INR 100,000` where the web produces `₹1,00,000` — on every price on
 * every screen — and a throw there is an import-time crash with no screen
 * mounted to catch it (E8).
 *
 * Hermes ships `Intl` on both platforms in the React Native version this
 * app targets, so the expected outcome is that this never fires. It is
 * here because "expected" is not "measured", and the difference between a
 * working build and a wrong one is otherwise invisible until somebody
 * screenshots a price. If it does fire, the remedy is named in
 * docs/APP.md §7: `@formatjs/intl-numberformat` plus its `en-IN` locale
 * data, installed before the first import of `@shared/format`.
 *
 * It reports; it never throws. A diagnostic must not become the fault.
 */

/** What `formatCurrency(100000)` must produce. Asserted in `test/shared-helpers.spec.ts` too. */
export const EXPECTED_LAKH = "₹1,00,000";

export interface IntlCheck {
  ok: boolean;
  got: string;
}

export function checkIndianGrouping(): IntlCheck {
  try {
    const got = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(100000);
    return { ok: got === EXPECTED_LAKH, got };
  } catch (err) {
    return { ok: false, got: `threw: ${String(err)}` };
  }
}
