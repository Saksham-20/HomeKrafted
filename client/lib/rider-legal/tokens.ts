/**
 * Splitting a line of rider-document text around its tokens.
 *
 * The client's policy documents may use two tokens (`{{supportEmail}}`,
 * `{{grievanceEmail}}`, `lib/policies/tokens.ts`), and that splitter is
 * reused here unchanged. These documents add exactly one more,
 * `{{legalName}}`, because an independent-contractor agreement has to name
 * the company on the other side of it — and the name lives in
 * `lib/legal.ts`, so typing it into the prose would be a second copy of a
 * legal fact that has to change in one place. (It is the client's own
 * wording, from their reviewed policies; nothing here invents it.)
 *
 * Pure: it decides where a token starts and ends and nothing else. What a
 * token *says* is the renderer's job, read live from `lib/legal.ts`, so a
 * detail that is still a placeholder prints "not published yet" and never
 * a made-up value.
 */
import { splitPolicyText } from "@/lib/policies/tokens";
import type { PolicyToken } from "@/lib/policies/tokens";

export type RiderToken = PolicyToken | "legalName";

export type RiderTextPart =
  | { type: "text"; value: string }
  | { type: "token"; name: RiderToken }
  | { type: "email"; value: string };

const LEGAL_NAME_TOKEN = "{{legalName}}";

export function splitRiderText(text: string): RiderTextPart[] {
  const parts: RiderTextPart[] = [];
  text.split(LEGAL_NAME_TOKEN).forEach((piece, index) => {
    if (index > 0) parts.push({ type: "token", name: "legalName" });
    if (piece !== "") parts.push(...splitPolicyText(piece));
  });
  return parts;
}
