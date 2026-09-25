import type { ReactNode } from "react";
import legal from "@/components/legal/LegalPage.module.css";
import { LEGAL_ENTITY, isPlaceholder } from "@/lib/legal";
import { splitRiderText, type RiderToken } from "@/lib/rider-legal/tokens";

const TOKEN_VALUES: Record<RiderToken, () => string> = {
  supportEmail: () => LEGAL_ENTITY.supportEmail,
  grievanceEmail: () => LEGAL_ENTITY.grievanceEmail,
  legalName: () => LEGAL_ENTITY.legalName,
};

/** Only the two mailboxes become links; the company's name is plain text. */
const IS_EMAIL_TOKEN: Record<RiderToken, boolean> = {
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
 * `lib/rider-legal/tokens.ts`; this is only what each token prints.
 */
export function RiderText({ text }: { text: string }): ReactNode {
  return (
    <>
      {splitRiderText(text).map((part, index) => {
        if (part.type === "text") return part.value;

        const value = part.type === "token" ? TOKEN_VALUES[part.name]() : part.value;
        if (isPlaceholder(value)) {
          return (
            <span key={index} className={legal.pending}>
              not published yet
            </span>
          );
        }

        const isLink = part.type === "email" || IS_EMAIL_TOKEN[part.name];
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
