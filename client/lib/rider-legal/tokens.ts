/**
 * Splitting a line of rider-document text around its tokens.
 *
 * The client's policy documents may use two tokens (`{{supportEmail}}`,
 * `{{grievanceEmail}}`, `lib/policies/tokens.ts`), and that splitter is
 * reused here unchanged. These documents add three more:
 *
 * - `{{legalName}}`, because an independent-contractor agreement has to name
 *   the company on the other side of it — and the name lives in
 *   `lib/legal.ts`, so typing it into the prose would be a second copy of a
 *   legal fact that has to change in one place. (It is the client's own
 *   wording, from their reviewed policies; nothing here invents it.)
 * - `{{deleteAccountLink}}` and `{{privacyLink}}`, which render as links to
 *   the two pages rather than as text. A route typed into a sentence is a
 *   URL that goes stale the day a path moves, and the privacy policy has to
 *   point at the account-deletion page (`/rider/delete-account`) from its
 *   data-rights section. The label is the page's own title
 *   (`rider-legal.spec.ts` holds the two equal), so the sentence and the
 *   page it names cannot drift apart.
 *
 * Pure: it decides where a token starts and ends and nothing else. What a
 * token *says* is the renderer's job, read live from `lib/legal.ts`, so a
 * detail that is still a placeholder prints "not published yet" and never
 * a made-up value.
 */
import { splitPolicyText } from "@/lib/policies/tokens";
import type { PolicyToken } from "@/lib/policies/tokens";
import { RIDER_DELETE_ACCOUNT_PATH, RIDER_PRIVACY_PATH } from "./types";

export type RiderLinkToken = "deleteAccountLink" | "privacyLink";

export type RiderToken = PolicyToken | "legalName" | RiderLinkToken;

/** Where each link token goes and what it reads as. */
export const RIDER_LINK_TOKENS: Record<RiderLinkToken, { href: string; text: string }> = {
  deleteAccountLink: { href: RIDER_DELETE_ACCOUNT_PATH, text: "Delete your Homekrafted Rider account" },
  privacyLink: { href: RIDER_PRIVACY_PATH, text: "Rider Privacy Policy" },
};

export function isRiderLinkToken(name: RiderToken): name is RiderLinkToken {
  return Object.prototype.hasOwnProperty.call(RIDER_LINK_TOKENS, name);
}

export type RiderTextPart =
  | { type: "text"; value: string }
  | { type: "token"; name: RiderToken }
  | { type: "email"; value: string };

/** The tokens this file adds to the client's two. The capture group keeps them in the split. */
const OWN_TOKEN = /(\{\{(?:legalName|deleteAccountLink|privacyLink)\}\})/;

export function splitRiderText(text: string): RiderTextPart[] {
  const parts: RiderTextPart[] = [];
  for (const piece of text.split(OWN_TOKEN)) {
    if (piece === "") continue;
    const own = /^\{\{(legalName|deleteAccountLink|privacyLink)\}\}$/.exec(piece);
    if (own) parts.push({ type: "token", name: own[1] as RiderToken });
    else parts.push(...splitPolicyText(piece));
  }
  return parts;
}
