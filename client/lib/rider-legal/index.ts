/**
 * The rider legal documents and the public routes around them (2026-09-25):
 * the Rider Agreement, the Rider Privacy Policy, the "Ride with Homekrafted"
 * recruitment page and — since R6a — the "Delete your Homekrafted Rider
 * account" page Google Play requires (`delete-account.ts`).
 *
 * **This is not exported from `lib/policies/index.ts`, and must not be.**
 * That registry is the client's sixteen reviewed documents and it feeds the
 * footer; these two are our own drafts pending legal review, and belong in
 * neither. `rider-legal.spec.ts` fails the build if the registry reaches
 * for this folder.
 */
import { RIDER_AGREEMENT } from "./agreement";
import { RIDER_PRIVACY } from "./privacy";
import { RIDER_DELETE_ACCOUNT } from "./delete-account";
import { RIDER_DELETE_ACCOUNT_PATH } from "./types";
import type { RiderLegalDoc, RiderLegalSlug, RiderPage } from "./types";

export { RIDER_AGREEMENT } from "./agreement";
export { RIDER_PRIVACY } from "./privacy";
export { RIDER_DELETE_ACCOUNT } from "./delete-account";
export { RIDE_WITH_US } from "./recruitment";
export type { RideWithUsContent, RideStep } from "./recruitment";
export type { RiderInfoPage, RiderLegalDoc, RiderLegalSlug, RiderPage } from "./types";
export { RIDER_DELETE_ACCOUNT_PATH, RIDER_PRIVACY_PATH } from "./types";
export {
  RIDER_AGREEMENT_VERSION,
  RIDER_LEGAL_EFFECTIVE_DATE,
  RIDER_PRIVACY_VERSION,
} from "./versions";

export const RIDER_LEGAL_DOCS: readonly RiderLegalDoc[] = [RIDER_AGREEMENT, RIDER_PRIVACY];

export function riderLegalBySlug(slug: RiderLegalSlug): RiderLegalDoc {
  const doc = RIDER_LEGAL_DOCS.find((candidate) => candidate.slug === slug);
  if (!doc) throw new Error(`Unknown rider legal document: ${slug}`);
  return doc;
}

/** The recruitment page's route. */
export const RIDER_HOME_PATH = "/rider";

/**
 * Every public rider route — what the crawler sitemap lists and what the
 * spec checks `robots.ts` leaves open. The recruitment page first, then the
 * two documents, then the account-deletion page (R6a: Google Play requires a
 * public web page where a user can ask for their account to be deleted; it is
 * **not** a third document — nothing on it is accepted — so it is not in
 * `RIDER_LEGAL_DOCS`).
 */
export const RIDER_PUBLIC_PATHS: readonly string[] = [
  RIDER_HOME_PATH,
  ...RIDER_LEGAL_DOCS.map((doc) => doc.path),
  RIDER_DELETE_ACCOUNT_PATH,
];

/**
 * A group for the human-readable `/sitemap` page. Kept out of
 * `SITEMAP_GROUPS` (`lib/policies`) on purpose — see the file header.
 */
export const RIDER_SITEMAP_GROUP: { title: string; links: readonly { label: string; href: string }[] } = {
  title: "Ride with Homekrafted",
  links: [
    { label: "Become a delivery rider", href: RIDER_HOME_PATH },
    ...RIDER_LEGAL_DOCS.map((doc) => ({ label: doc.title, href: doc.path })),
    { label: RIDER_DELETE_ACCOUNT.title, href: RIDER_DELETE_ACCOUNT_PATH },
  ],
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * `"2026-09-25"` → `"25 September 2026"`.
 *
 * Done by hand rather than through `Date`/`Intl`: a date-only ISO string
 * parses as UTC midnight, and formatting it in a zone behind UTC shows the
 * day before — the kind of off-by-one nobody notices on a legal page until
 * it is in a screenshot. There is no clock and no locale here. A string
 * that is not `YYYY-MM-DD` is returned unchanged, so a bad constant shows
 * up on the page instead of vanishing.
 */
export function formatEffectiveDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return iso;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/** The id a numbered section's heading carries, and the contents list links to. */
export function riderLegalSectionId(position: number): string {
  return `section-${position}`;
}

export interface RiderLegalSection {
  id: string;
  /** The heading as written, including its number ("1. Who this agreement is between"). */
  text: string;
}

/** A document's numbered sections, in order — the contents list. */
export function riderLegalSections(doc: RiderPage): RiderLegalSection[] {
  const sections: RiderLegalSection[] = [];
  for (const block of doc.blocks) {
    if (block.kind === "h2") {
      sections.push({ id: riderLegalSectionId(sections.length + 1), text: block.text });
    }
  }
  return sections;
}
