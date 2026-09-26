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

/** The two documents' routes, and the one page that is not a document. Held here, a leaf, so `tokens.ts` can link to them without importing the registry. */
export const RIDER_PRIVACY_PATH = "/rider/privacy" as const;
export const RIDER_DELETE_ACCOUNT_PATH = "/rider/delete-account" as const;

/**
 * What every page rendered by `RiderLegalDocument` has: a route, a title, an
 * opening paragraph and blocks.
 *
 * `version` and `effectiveDate` are optional here because only a *document* a
 * rider accepts has them — a rider's acceptance is recorded against that
 * version. `RiderLegalDoc` makes them required; the account-deletion page
 * (`RiderInfoPage`) is instructions, not something anybody accepts, and
 * printing a version under it would imply a consent record that does not
 * exist.
 */
export interface RiderPage {
  slug: string;
  /** The public route. */
  path: string;
  /** The page's `<h1>`. */
  title: string;
  /** Meta description, one sentence, at most 160 characters. */
  description: string;
  /** The page's opening paragraph, set under the title. */
  lead: string;
  version?: string;
  effectiveDate?: string;
  blocks: readonly PolicyBlock[];
}

export interface RiderLegalDoc extends RiderPage {
  slug: RiderLegalSlug;
  /** The public route. Play's data-safety form and the app both link to it. */
  path: "/rider/terms" | typeof RIDER_PRIVACY_PATH;
  /** `YYYY-MM-DD.N` — what a rider's acceptance is recorded against. */
  version: string;
  /** `YYYY-MM-DD`. Displayed as a long date by `formatEffectiveDate`. */
  effectiveDate: string;
}

/** A page in the rider documents' frame that is not a document: no version, no acceptance. */
export interface RiderInfoPage extends RiderPage {
  slug: "delete-account";
  path: typeof RIDER_DELETE_ACCOUNT_PATH;
}
