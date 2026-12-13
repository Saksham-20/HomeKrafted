/**
 * "Maker of the week" (2026-12-13) — the client's copy of the server's
 * shape (`server/src/common/maker-of-week.ts`), plus the words for the
 * week's social post. Pure, shared with the app.
 */
export interface MakerOfTheWeek {
  vendorId: string;
  blurb: string;
  /** The Monday it was picked for, `YYYY-MM-DD`. */
  weekOf: string;
}

/** Mirrors `MAKER_BLURB_MAX` on the server. */
export const MAKER_BLURB_MAX = 280;

/** The Monday on or before `date`, `YYYY-MM-DD` (local calendar). */
export function mondayOf(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Read a stored value defensively: anything not a full pick is "nobody". */
export function parseMakerOfTheWeek(value: unknown): MakerOfTheWeek | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  return typeof v.vendorId === "string" && v.vendorId && typeof v.blurb === "string" && typeof v.weekOf === "string"
    ? { vendorId: v.vendorId, blurb: v.blurb, weekOf: v.weekOf }
    : null;
}

/** A ready-to-paste caption for Instagram, Facebook or a WhatsApp status. */
export function socialCaption(makerName: string, blurb: string, shopUrl: string): string {
  return [
    `✨ Maker of the week: ${makerName} ✨`,
    "",
    blurb.trim(),
    "",
    `Made at home, by hand. See their shop: ${shopUrl}`,
    "",
    "#Homekrafted #MakerOfTheWeek #Handmade #MadeAtHome #ShopLocal #Tricity",
  ].join("\n");
}
