import type { ReactNode } from "react";
import clsx from "clsx";
import { AlertTriangle } from "lucide-react";
import { LegalDetail } from "@/components/legal/LegalDetail";
import legal from "@/components/legal/LegalPage.module.css";
import { LEGAL_ENTITY, isPlaceholder, missingDetails } from "@/lib/legal";
import {
  formatEffectiveDate,
  riderLegalSectionId,
  riderLegalSections,
  type RiderPage,
} from "@/lib/rider-legal";
import type { PolicyBlock } from "@/lib/policies/types";
import { RiderText } from "./RiderText";
import styles from "./RiderLegalDocument.module.css";

/**
 * One rider legal document (`lib/rider-legal/`) in the same shell the
 * client's policy pages use — or the one page in that frame that is not a
 * document, `/rider/delete-account`, which has no version to print because
 * nobody accepts it (`RiderPage`'s `version` is optional for exactly that).
 *
 * **Why this is not `PolicyDocument` / `LegalPage`.** Both are right for the
 * client's sixteen reviewed documents and wrong for ours in one visible way:
 * `LegalPage` prints "Last updated 20 September 2026" under every title — a
 * date that belongs to *those* documents. A rider's acceptance is recorded
 * against a **version and an effective date**, so this page prints those
 * instead, and printing a second, older date beside them would be a page
 * contradicting itself. Everything else — the measure, the type, the
 * banner — is `LegalPage.module.css`, imported rather than copied, so the
 * two cannot look different.
 *
 * The frame is ours and the words arrive as data. Nothing here says
 * "draft": that marker lives in the source of each document file, where a
 * reviewer will see it, and is not shown to a rider.
 */
export function RiderLegalDocument({ doc }: { doc: RiderPage }) {
  // The "some details are not published yet" banner is about the officer
  // block's name, phone and address. A page without one (the account-deletion
  // page uses only the support mailbox) has nothing for it to explain, and on a
  // page a Play reviewer opens it would read as unfinished — the same rule as
  // `LegalPage`'s `showsBusinessDetails`.
  const showsBusinessDetails = doc.blocks.some((block) => block.kind === "officer");
  const missing = showsBusinessDetails ? missingDetails() : [];
  const sections = riderLegalSections(doc);

  return (
    <article className={clsx("container", "container-prose")}>
      <div className={legal.page}>
        <header className={legal.header}>
          <h1 className={legal.title}>{doc.title}</h1>
          <p className={legal.intro}>
            <RiderText text={doc.lead} />
          </p>
          {doc.version && doc.effectiveDate && (
            <p className={legal.updated}>
              Version {doc.version} · Effective {formatEffectiveDate(doc.effectiveDate)}
            </p>
          )}
        </header>

        {missing.length > 0 && (
          <div className={legal.banner} role="note">
            <AlertTriangle size={18} strokeWidth={1.8} aria-hidden="true" />
            <p>
              <strong>Some business details are not published yet.</strong> Homekrafted&rsquo;s{" "}
              {joinWords(missing)} {missing.length === 1 ? "is" : "are"}{" "}
              still being finalised and shown below as &ldquo;not published yet&rdquo;. For
              anything urgent, email{" "}
              <a href={`mailto:${LEGAL_ENTITY.supportEmail}`}>{LEGAL_ENTITY.supportEmail}</a>.
            </p>
          </div>
        )}

        <nav className={styles.contents} aria-label="Contents">
          <p className={styles.contentsTitle}>Contents</p>
          <ul className={styles.contentsList}>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.text}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={legal.body}>
          {withHeadingPositions(doc.blocks).map(({ block, position }, index) => (
            <Block key={index} block={block} headingPosition={position} />
          ))}
        </div>
      </div>
    </article>
  );
}

/**
 * Each block with its heading's position (1, 2, 3…) when it is a heading —
 * the number the contents list links to. Counted outside the component so
 * render has nothing to mutate, and by the same function
 * (`riderLegalSections`) that builds the list, so the two cannot disagree.
 */
function withHeadingPositions(
  blocks: readonly PolicyBlock[],
): { block: PolicyBlock; position: number }[] {
  let headings = 0;
  return blocks.map((block) => ({ block, position: block.kind === "h2" ? ++headings : 0 }));
}

function Block({ block, headingPosition }: { block: PolicyBlock; headingPosition: number }): ReactNode {
  switch (block.kind) {
    case "h2":
      return (
        <h2 id={riderLegalSectionId(headingPosition)} className={styles.sectionHeading}>
          {block.text}
        </h2>
      );
    case "p":
      return (
        <p>
          <RiderText text={block.text} />
        </p>
      );
    case "ul":
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>
              <RiderText text={item} />
            </li>
          ))}
        </ul>
      );
    case "lines":
      return (
        <p>
          {block.lines.map((line, index) => (
            <span key={index}>
              {index > 0 && <br />}
              <RiderText text={line} />
            </span>
          ))}
        </p>
      );
    case "officer":
      return <GrievanceOfficer />;
  }
}

/**
 * The grievance officer's details, read live from `LEGAL_ENTITY` so a value
 * that has not been supplied says so instead of printing a bracketed tag.
 * Same block, same fields and same fallbacks as `PolicyDocument`'s — which
 * keeps its own private, so it is restated here rather than exported from a
 * file this page does not own.
 */
function GrievanceOfficer(): ReactNode {
  const address = LEGAL_ENTITY.address.every(isPlaceholder)
    ? LEGAL_ENTITY.address[0]
    : LEGAL_ENTITY.address.join(", ");

  return (
    <div>
      <LegalDetail label="Name" value={LEGAL_ENTITY.grievanceOfficer} />
      <LegalDetail label="Designation" value="Grievance Officer" />
      <LegalDetail label="Company" value={LEGAL_ENTITY.legalName} />
      <LegalDetail
        label="Email"
        value={LEGAL_ENTITY.grievanceEmail}
        href={`mailto:${LEGAL_ENTITY.grievanceEmail}`}
      />
      <LegalDetail label="Phone" value={LEGAL_ENTITY.supportPhone} />
      <LegalDetail label="Address" value={address} />
    </div>
  );
}

/** "a", "a and b", "a, b and c". */
function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
