import type { ReactNode } from "react";
import Link from "next/link";
import legal from "@/components/legal/LegalPage.module.css";
import { LEGAL_ENTITY, isPlaceholder } from "@/lib/legal";
import {
  RIDER_LINK_TOKENS,
  isRiderLinkToken,
  splitRiderText,
  type RiderLinkToken,
  type RiderToken,
} from "@/lib/rider-legal/tokens";

/** The tokens that read a company detail out of `lib/legal.ts` (everything but the two link tokens). */
type CompanyToken = Exclude<RiderToken, RiderLinkToken>;

const TOKEN_VALUES: Record<CompanyToken, () => string> = {
  supportEmail: () => LEGAL_ENTITY.supportEmail,
  grievanceEmail: () => LEGAL_ENTITY.grievanceEmail,
  legalName: () => LEGAL_ENTITY.legalName,
};

/** Only the two mailboxes become links; the company's name is plain text. */
const IS_EMAIL_TOKEN: Record<CompanyToken, boolean> = {
  supportEmail: true,
  grievanceEmail: true,
  legalName: false,
};

/**
 * A line of rider-document (or recruitment-page) text with its tokens
 * resolved from `lib/legal.ts` and its email addresses linked.
 *
 * The same rule as the client's policy pages, on purpose: a detail that is
 * still a placeholder renders "not published yet", never a made-up value
 * and never the raw `TO BE FILLED` marker. The splitting is
 * `lib/rider-legal/tokens.ts`; this is only what each token prints. The two
 * link tokens (`{{deleteAccountLink}}`, `{{privacyLink}}`) are not company
 * details and cannot be placeholders — they print a link to one of our own
 * pages, labelled with that page's title.
 */
export function RiderText({ text }: { text: string }): ReactNode {
  return (
    <>
      {splitRiderText(text).map((part, index) => {
        if (part.type === "text") return part.value;

        if (part.type === "token" && isRiderLinkToken(part.name)) {
          const link = RIDER_LINK_TOKENS[part.name];
          return (
            <Link key={index} href={link.href}>
              {link.text}
            </Link>
          );
        }

        // Past the link branch a token is one of the company-detail tokens; the
        // narrowing does not survive the early return, so name it once here.
        const detail = part.type === "token" ? (part.name as CompanyToken) : null;
        const value = detail ? TOKEN_VALUES[detail]() : part.type === "email" ? part.value : "";
        if (isPlaceholder(value)) {
          return (
            <span key={index} className={legal.pending}>
              not published yet
            </span>
          );
        }

        const isLink = detail === null || IS_EMAIL_TOKEN[detail];
        return isLink ? (
          <a key={index} href={`mailto:${value}`}>
            {value}
          </a>
        ) : (
          value
        );
      })}
    </>
  );
}
