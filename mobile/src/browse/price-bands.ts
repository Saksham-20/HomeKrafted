/**
 * Price as bands rather than a two-handle range.
 *
 * The web drags a slider; React Native has no built-in one and
 * `@react-native-community/slider` is a native module, which is a
 * dev-client rebuild and an EAS build for a control that is fiddly under
 * a thumb. Both of the incumbents this app takes its density from ship
 * bands. What matters is that a band writes the **same `[min, max]`** the
 * shared codec already carries, so a `?minPrice=&maxPrice=` deep link
 * still round-trips and a share back to the web is still a URL `/shop`
 * understands.
 *
 * Derived from the loaded set, never hardcoded: a catalogue of ₹80–₹400
 * pickles and one of ₹900–₹6,000 hampers need different cuts, and a fixed
 * "Under ₹500 / ₹500–1000 / ₹1000+" renders two empty bands on the first
 * and one on the second.
 *
 * The cuts are the **terciles of the observed range**, not of the count.
 * Quantiles would produce three equally-full bands whose labels move
 * every time the catalogue does — "Under ₹340" one day and "Under ₹355"
 * the next, on a control somebody is trying to learn. Range terciles are
 * stable while the catalogue's shape is, and they are what the numbers on
 * the labels actually claim.
 */
export interface PriceBand {
  key: string;
  label: string;
  min: number;
  max: number;
}

/** Round to something a person would say: 50 under ₹1,000, else 100. */
function tidy(value: number): number {
  const step = value < 1000 ? 50 : 100;
  return Math.max(step, Math.round(value / step) * step);
}

export function priceBandsFor(bounds: [number, number] | null): PriceBand[] {
  if (!bounds) return [];
  const [min, max] = bounds;
  // A catalogue that is all one price has no bands to offer. Rendering
  // three identical ones would be a control that cannot change anything.
  if (max - min < 100) return [];

  const lower = tidy(min + (max - min) / 3);
  const upper = tidy(min + ((max - min) * 2) / 3);
  // Tidying can collapse two cuts onto the same number on a narrow
  // range; two bands is an honest answer, three identical ones is not.
  if (upper <= lower) {
    return [
      { key: "lo", label: `Under ₹${lower}`, min, max: lower },
      { key: "hi", label: `₹${lower} and up`, min: lower, max },
    ];
  }
  return [
    { key: "lo", label: `Under ₹${lower}`, min, max: lower },
    { key: "mid", label: `₹${lower} – ₹${upper}`, min: lower, max: upper },
    { key: "hi", label: `₹${upper} and up`, min: upper, max },
  ];
}
