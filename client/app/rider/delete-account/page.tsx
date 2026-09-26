import { pageMetadata } from "@/lib/seo";
import { RiderLegalDocument } from "@/components/rider-legal/RiderLegalDocument";
import { RIDER_DELETE_ACCOUNT } from "@/lib/rider-legal";

/**
 * `/rider/delete-account` — where a delivery rider asks for their account, and
 * the data linked to it, to be deleted (R6a). Google Play requires a public
 * web page for this beside the in-app path, and the Data safety form's
 * deletion-URL field points here. Our own draft pending legal review, held as
 * data in `lib/rider-legal/delete-account.ts`: **not** one of the client's
 * reviewed policies and **not** one of the two rider documents (nobody accepts
 * it, so it prints no version).
 *
 * Public and indexable — Play's reviewers and a rider with a lost phone both
 * arrive from outside the app. It sits under the ordinary consumer chrome:
 * `/rider` is not a portal prefix (`ConsumerChrome`, `robots.ts`), and the
 * location prompt is suppressed under it.
 *
 * The tab title is "Delete your rider account" — the root layout's
 * `title.template` appends the brand, and the page's own `<h1>` carries the
 * full app name ("Delete your Homekrafted Rider account").
 */
export const metadata = pageMetadata({
  title: "Delete your rider account",
  description: RIDER_DELETE_ACCOUNT.description,
  path: RIDER_DELETE_ACCOUNT.path,
});

export default function RiderDeleteAccountPage() {
  return <RiderLegalDocument doc={RIDER_DELETE_ACCOUNT} />;
}
