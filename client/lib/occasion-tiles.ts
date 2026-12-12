/**
 * The home page's occasion doors (client brief, 2026-12-02): one colour
 * block per occasion, FNP-style — a pastel card whose picture sits on the
 * same pastel, so card and photograph read as one surface.
 *
 * The pictures are **generated art, not products** (owner, 2026-12-02:
 * "no generated pictures for products but we can make the banners and
 * other things like categories"); logged in `docs/IMAGE-LICENSES.md`.
 * `tint` is sampled from each picture's own backdrop — change a picture,
 * re-sample its tint, or the card shows a seam. Every `ink` clears 7:1 on
 * its `tint`.
 *
 * An occasion an admin adds later has no entry: it takes the next colour
 * of `FALLBACK` by position and the drawn mark (`OccasionTile`'s art), so
 * a new row is never a blank card.
 */
export interface OccasionTileArt {
  /** A picture under `/public`, or none — the caller draws the mark. */
  image?: string;
  tint: string;
  ink: string;
}

const ART: Record<string, OccasionTileArt> = {
  birthday: { image: "/images/occasions/birthday.jpg", tint: "#EDDBA3", ink: "#4A2E05" },
  anniversary: { image: "/images/occasions/anniversary.jpg", tint: "#F3D2D9", ink: "#6B1D3A" },
  "baby-shower": { image: "/images/occasions/baby-shower.jpg", tint: "#C4E0ED", ink: "#15324B" },
  corporate: { image: "/images/occasions/corporate.jpg", tint: "#CCE9D9", ink: "#113828" },
  diwali: { image: "/images/occasions/diwali.jpg", tint: "#F3CCB6", ink: "#6B2410" },
  housewarming: { image: "/images/occasions/housewarming.jpg", tint: "#D5C7E3", ink: "#3B1E66" },
  "karwa-chauth": { image: "/images/occasions/karwa-chauth.jpg", tint: "#F9D6D4", ink: "#6B1D24" },
  "raksha-bandhan": { image: "/images/occasions/raksha-bandhan.jpg", tint: "#FCE4B8", ink: "#5A3306" },
  "thank-you": { image: "/images/occasions/thank-you.jpg", tint: "#D3F0EE", ink: "#103B38" },
  wedding: { image: "/images/occasions/wedding.jpg", tint: "#F6DDF0", ink: "#5A1A4A" },
};

const FALLBACK: readonly OccasionTileArt[] = [
  { tint: "#FEF0B8", ink: "#4A2E05" },
  { tint: "#FCE0E8", ink: "#6B1D3A" },
  { tint: "#DCEEFB", ink: "#15324B" },
  { tint: "#D7F3E6", ink: "#113828" },
  { tint: "#FADFD4", ink: "#6B2410" },
  { tint: "#E9DDFB", ink: "#3B1E66" },
];

/**
 * The colour and picture for an occasion door. An admin-set `imageSrc`
 * wins over the generated art (data before decoration); it keeps the
 * slug's tint, or the fallback colour at `index`.
 */
export function occasionTileArt(slug: string, index: number, imageSrc?: string): OccasionTileArt {
  const known = Object.hasOwn(ART, slug) ? ART[slug] : undefined;
  const base = known ?? FALLBACK[index % FALLBACK.length];
  return { ...base, image: imageSrc || known?.image };
}
