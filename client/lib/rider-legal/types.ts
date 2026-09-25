/**
 * The shape of a rider legal document (2026-09-25).
 *
 * **These two documents are OUR drafts, not the client's wording**, which
 * is why they live here and not in `lib/policies/`. That registry is the
 * client's sixteen reviewed documents; it feeds the footer and the client
 * sitemap page, and an unreviewed draft in it would put itself in both.
 * The block vocabulary is borrowed from it (`PolicyBlock` and its
 * builders) so the two read the same, and nothing here changes it.
 *
 * Pure data, no React, no DOM — `lib/` is a two-package contract
 * (`shared-boundary.spec.ts`). The renderer is
 * `components/rider-legal/RiderLegalDocument.tsx`.
 */
import type { PolicyBlock } from "@/lib/policies/types";

export type { PolicyBlock } from "@/lib/policies/types";
export { h2, p, ul, lines, officer } from "@/lib/policies/types";

export type RiderLegalSlug = "agreement" | "privacy";

export interface RiderLegalDoc {
  slug: RiderLegalSlug;
  /** The public route. Play's data-safety form and the app both link to it. */
  path: "/rider/terms" | "/rider/privacy";
  /** The page's `<h1>`. */
  title: string;
  /** Meta description, one sentence, at most 160 characters. */
  description: string;
  /** The document's opening paragraph, set under the title. */
  lead: string;
  /** `YYYY-MM-DD.N` — what a rider's acceptance is recorded against. */
  version: string;
  /** `YYYY-MM-DD`. Displayed as a long date by `formatEffectiveDate`. */
  effectiveDate: string;
  blocks: readonly PolicyBlock[];
}
