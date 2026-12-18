import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { stripComments } from "@/lib/testing/strip-comments";
import { LEGAL_ENTITY } from "@/lib/legal";
import { POLICY_DOCS, FOOTER_COLUMNS, SITEMAP_GROUPS, type PolicyBlock } from "@/lib/policies";
import {
  RIDER_AGREEMENT,
  RIDER_AGREEMENT_VERSION,
  RIDER_DELETE_ACCOUNT,
  RIDER_DELETE_ACCOUNT_PATH,
  RIDER_HOME_PATH,
  RIDER_LEGAL_DOCS,
  RIDER_LEGAL_EFFECTIVE_DATE,
  RIDER_PRIVACY,
  RIDER_PRIVACY_PATH,
  RIDER_PRIVACY_VERSION,
  RIDER_PUBLIC_PATHS,
  RIDER_SITEMAP_GROUP,
  RIDE_WITH_US,
  formatEffectiveDate,
  riderLegalSectionId,
  riderLegalSections,
  type RiderLegalDoc,
  type RiderPage,
} from "./index";
import { RIDER_LINK_TOKENS, isRiderLinkToken, splitRiderText } from "./tokens";

/*
  The rider legal documents are OUR drafts, and these are the checks that keep
  a draft from saying something it cannot back. Like `policies.spec.ts` they
  say nothing about whether a sentence is *good* — a lawyer decides that —
  only that no fill-in tag, invented figure, promise or broken route reaches a
  rider. Every rule is named after what it protects.
*/

const CLIENT_ROOT = join(__dirname, "..", "..");
const APP_ROOT = join(CLIENT_ROOT, "app");

function read(relative: string): string {
  return readFileSync(join(CLIENT_ROOT, relative), "utf8");
}

function pageExists(path: string): boolean {
  const dir = path === "/" ? APP_ROOT : join(APP_ROOT, ...path.split("/").filter(Boolean));
  return existsSync(join(dir, "page.tsx"));
}

/** Every string a document renders, in order — headings included. */
function textOf(blocks: readonly PolicyBlock[]): string[] {
  return blocks.flatMap((block) => {
    switch (block.kind) {
      case "h2":
      case "p":
        return [block.text];
      case "ul":
        return [...block.items];
      case "lines":
        return [...block.lines];
      case "officer":
        return [];
    }
  });
}

const allText = (doc: RiderPage): string[] => [doc.title, doc.lead, doc.description, ...textOf(doc.blocks)];

/** The recruitment page's words, flattened. */
function recruitmentText(): string[] {
  const c = RIDE_WITH_US;
  return [
    c.eyebrow,
    c.title,
    c.lede,
    c.storeStatus,
    c.contactLine,
    c.work.heading,
    c.work.intro,
    c.work.ledgerTitle,
    ...c.work.steps,
    c.work.independent,
    c.who.heading,
    c.who.intro,
    c.who.everyoneHeading,
    ...c.who.everyone,
    c.who.motorHeading,
    ...c.who.motor,
    c.apply.heading,
    ...c.apply.steps.flatMap((step) => [step.title, step.body]),
    c.read.heading,
    c.read.intro,
    c.contact.heading,
    c.contact.body,
  ];
}

/** A rupee sign, "Rs", "INR" or the word "rupee(s)" — any way of writing a price. */
const CURRENCY = /₹|\bRs\b|\bINR\b|\brupees?\b/i;

describe("the two version constants", () => {
  it.each([
    ["RIDER_AGREEMENT_VERSION", RIDER_AGREEMENT_VERSION],
    ["RIDER_PRIVACY_VERSION", RIDER_PRIVACY_VERSION],
  ])("%s is a date, a dot and a counter — the shape the server validates a consent against", (_name, version) => {
    expect(version).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  });

  it("RIDER_LEGAL_EFFECTIVE_DATE is a plain calendar date", () => {
    expect(RIDER_LEGAL_EFFECTIVE_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("are each declared on one line as `export const NAME = \"value\";`, so the parity check can read them with a regex", () => {
    const source = read("lib/rider-legal/versions.ts");
    for (const [name, value] of [
      ["RIDER_AGREEMENT_VERSION", RIDER_AGREEMENT_VERSION],
      ["RIDER_PRIVACY_VERSION", RIDER_PRIVACY_VERSION],
      ["RIDER_LEGAL_EFFECTIVE_DATE", RIDER_LEGAL_EFFECTIVE_DATE],
    ]) {
      const declared = new RegExp(`^export const ${name} = "([^"]+)";$`, "m").exec(source);
      expect({ name, declared: declared?.[1] }).toEqual({ name, declared: value });
    }
  });

  it("are the ones each document announces on its own page", () => {
    expect(RIDER_AGREEMENT.version).toBe(RIDER_AGREEMENT_VERSION);
    expect(RIDER_PRIVACY.version).toBe(RIDER_PRIVACY_VERSION);
    for (const doc of RIDER_LEGAL_DOCS) expect(doc.effectiveDate).toBe(RIDER_LEGAL_EFFECTIVE_DATE);
  });
});

describe("the rider legal documents", () => {
  it("are exactly two, each with its own route, and each route has a page", () => {
    expect(RIDER_LEGAL_DOCS.map((doc) => doc.path)).toEqual(["/rider/terms", "/rider/privacy"]);
    for (const doc of RIDER_LEGAL_DOCS) expect(pageExists(doc.path)).toBe(true);
    expect(pageExists(RIDER_HOME_PATH)).toBe(true);
  });

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s has a title, an opening paragraph and a search description of at most 160 characters",
    (_slug, doc) => {
      expect(doc.title.trim()).not.toBe("");
      expect(doc.lead.trim()).not.toBe("");
      expect(doc.description.length).toBeGreaterThan(0);
      expect(doc.description.length).toBeLessThanOrEqual(160);
      expect(doc.blocks.length).toBeGreaterThan(0);
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s numbers its sections 1, 2, 3… in order, so a rider can say which one they mean",
    (_slug, doc) => {
      const headings = doc.blocks.flatMap((block) => (block.kind === "h2" ? [block.text] : []));
      expect(headings.length).toBeGreaterThan(5);
      headings.forEach((text, index) => {
        expect(text.startsWith(`${index + 1}. `)).toBe(true);
      });
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s never carries a fill-in tag, placeholder text or a lorem",
    (_slug, doc) => {
      for (const text of allText(doc)) {
        expect(text).not.toMatch(/\[INSERT/i);
        expect(text).not.toMatch(/TO BE FILLED/i);
        expect(text).not.toMatch(/\blorem\b/i);
      }
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s states no currency amount — the fee, the payout and the cash limit are settings, and live in the app",
    (_slug, doc) => {
      for (const text of allText(doc)) expect(text).not.toMatch(CURRENCY);
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s never says \"guarantee\" — nothing in this product is one",
    (_slug, doc) => {
      for (const text of allText(doc)) expect(text).not.toMatch(/guarantee/i);
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s uses no unknown token and hardcodes no email address — those come from lib/legal.ts",
    (_slug, doc) => {
      for (const text of allText(doc)) {
        for (const part of splitRiderText(text)) {
          if (part.type === "text") expect(part.value).not.toContain("{{");
          expect(part.type).not.toBe("email");
        }
      }
    },
  );

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s names the grievance officer through the live block, never in typed text",
    (_slug, doc) => {
      expect(doc.blocks.filter((block) => block.kind === "officer")).toHaveLength(1);
    },
  );

  /**
   * A numeral in a legal document is a fact. Each one below is here because
   * something in the product backs it; a number that is not on this list is
   * an invented one — a fee, a day, a limit — and fails the build until
   * somebody writes down where it comes from.
   */
  const SOURCED_NUMERALS: Record<string, string> = {
    "18": "the minimum age — enforced at sign-up (docs/RIDER-APP.md §2.1 step 3)",
    "4": "the delivery code is 4 digits, and only the last 4 digits of Aadhaar are kept (D12)",
    "8": "the first 8 digits of an Aadhaar number a rider is asked to cover before photographing the card (D12: a masked Aadhaar)",
    "30": "days a location point is kept — PING_RETENTION_DAYS, deleted by RiderLocationRetentionService (tied to the server constant by a test below)",
    "112": "India's national emergency number, and the server's default emergencyPhone",
    "2020": "the year of the Code on Social Security",
    "2023": "the year of the Digital Personal Data Protection Act",
  };

  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s contains only numerals that something in the product backs",
    (_slug, doc) => {
      const unsourced: string[] = [];
      for (const text of allText(doc)) {
        // "3. Who can ride" — the section number is furniture, not a claim.
        // "(see section 8)" is a cross-reference, checked in its own test below.
        const body = text.replace(/^\d+\.\s/, "").replace(/\bsections?\s+\d+\b/gi, "");
        for (const match of body.matchAll(/\d+/g)) {
          if (!(match[0] in SOURCED_NUMERALS)) unsourced.push(`${match[0]} in "${body.slice(0, 60)}"`);
        }
      }
      expect(unsourced).toEqual([]);
    },
  );
});

describe("cross-references between sections", () => {
  /**
   * A legal document that says "see section 8" and then gets a section
   * inserted above it points a rider at the wrong clause — and nothing else
   * fails. Every reference must be one listed here, and must land on the
   * heading it was written to point at; adding a reference means adding a row.
   */
  const AGREEMENT_REFERENCES: Record<number, RegExp> = {
    7: /^7\. Cash you collect belongs to Homekrafted$/,
    8: /^8\. Fees, payouts and tax$/,
    12: /^12\. Closing your account and your data$/,
  };

  it("in the agreement each \"section N\" lands on the clause it was written for", () => {
    const headings = RIDER_AGREEMENT.blocks.flatMap((block) => (block.kind === "h2" ? [block.text] : []));
    const referenced = new Set<number>();
    for (const text of textOf(RIDER_AGREEMENT.blocks)) {
      for (const match of text.matchAll(/\bsections?\s+(\d+)\b/gi)) referenced.add(Number(match[1]));
    }
    expect([...referenced].sort((a, b) => a - b)).toEqual(Object.keys(AGREEMENT_REFERENCES).map(Number));
    for (const [number, heading] of Object.entries(AGREEMENT_REFERENCES)) {
      expect(headings[Number(number) - 1]).toMatch(heading);
    }
  });

  it("in the privacy policy there are none — it points at the agreement's clauses by name, never by number", () => {
    for (const text of textOf(RIDER_PRIVACY.blocks)) expect(text).not.toMatch(/\bsections?\s+\d+\b/i);
  });
});

describe("what the documents say about how the product behaves", () => {
  const agreement = allText(RIDER_AGREEMENT).join("\n");
  const privacy = allText(RIDER_PRIVACY).join("\n");

  it("the agreement says rider cash is held for Homekrafted and settled by deposit or by deduction from payout", () => {
    expect(agreement).toMatch(/hold it for Homekrafted/);
    expect(agreement).toMatch(/deduct the balance from your next payout/);
    expect(agreement).toMatch(/deposit it yourself/);
  });

  it("the agreement says the buyer reads the delivery code out and the app never shows it to the rider", () => {
    expect(agreement).toMatch(/buyer reads out a 4-digit delivery code/);
    expect(agreement).toMatch(/never shown in your app/);
  });

  it("the agreement makes the rider an independent partner, free to go offline", () => {
    expect(agreement).toMatch(/independent contractor/);
    expect(agreement).toMatch(/does not make you an employee/);
    expect(agreement).toMatch(/go offline/);
  });

  it("the agreement promises no insurance the product does not provide", () => {
    expect(agreement).toMatch(/does not include accident, medical or vehicle insurance/);
    expect(agreement).not.toMatch(/insured by|insurance partner|covered by/i);
  });

  it("the agreement sends disputes to the courts at Chandigarh under Indian law", () => {
    expect(agreement).toMatch(/laws of India/);
    expect(agreement).toMatch(/courts at Chandigarh/);
  });

  it("the agreement keeps the four §7 gates on closing an account: cash, a job, a payout and a deposit", () => {
    expect(agreement).toMatch(/cash that is not settled/);
    expect(agreement).toMatch(/a delivery in progress/);
    expect(agreement).toMatch(/a payout or a cash deposit still being processed/);
  });

  it("the privacy policy collects location only while online or on a delivery", () => {
    expect(privacy).toMatch(/only while you are online or on a delivery/);
    expect(privacy).toMatch(/it stops when you go offline/);
  });

  /**
   * A retention period is a promise about what code does, so the policy prints
   * one only where a job deletes on that schedule. The plan (docs/RIDER-APP.md
   * §7) fixes 30 days for location points and 180 for delivery proofs:
   *
   * - **30 is printed**, because `RiderLocationRetentionService` has its own
   *   timer, reads no dispatch flag (it once rode on the dispatch tick, which
   *   is off in production, so nothing was ever deleted) and deletes every
   *   ping older than `PING_RETENTION_DAYS`. The figure here is read off that
   *   constant, so changing one without the other fails the build.
   * - **180 is not**: nothing deletes a `DeliveryProof` row or its file, so
   *   those are kept "for as long as we need them". To print 180, land that job
   *   (an e2e proving it deletes), then extend this test to name it.
   */
  it("the privacy policy names exactly one retention period, 30 days, and it is the location trail's", () => {
    const periods = textOf(RIDER_PRIVACY.blocks).flatMap((text) =>
      [...text.matchAll(/\b\d+[- ]days?\b/gi)].map((match) => ({ period: match[0].toLowerCase(), text })),
    );
    expect(periods.map((entry) => entry.period)).toEqual(["30 days"]);
    expect(periods[0].text).toMatch(/^The trail of location points the app records while you are online or on a delivery/);
  });

  it("the 30 days is the number the server deletes at — read off PING_RETENTION_DAYS, not restated", () => {
    const service = stripComments(read("../server/src/rider/location-retention.service.ts"));
    const days = /export const PING_RETENTION_DAYS\s*=\s*(\d+)/.exec(service)?.[1];
    expect(days).toBe("30");
    expect(privacy).toMatch(new RegExp(`for ${days} days, and then it is deleted automatically`));
  });

  it("the privacy policy says a location point is deleted automatically, and says so of nothing else", () => {
    const automatic = textOf(RIDER_PRIVACY.blocks).filter((text) => /automatic/i.test(text));
    expect(automatic).toHaveLength(1);
    expect(automatic[0]).toMatch(/^The trail of location points/);
  });

  it("the privacy policy keeps delivery proof photos, and everything else, for as long as they are needed — no period, no automatic deletion", () => {
    expect(privacy).toMatch(/Delivery proof photos: for as long as we need them/);
    expect(privacy).toMatch(/and the location an SOS alert carried: for as long as we need it/);
    expect(privacy).not.toMatch(/\b180\b/);
  });

  it("the privacy policy says a member of the team handles an erasure request — nothing erases a rider's rows by itself", () => {
    expect(privacy).toMatch(/a member of our team handles the request/);
    // The agreement says the same thing about the same button (its section 12).
    expect(agreement).toMatch(/Closing your account does not delete your data by itself\. A member of the Homekrafted team handles the request/);
  });

  it("the agreement does not say nothing is deleted automatically — the privacy policy says a location point is, after 30 days", () => {
    // Section 12 used to read "Nothing is deleted automatically", about the
    // close-account button. Read beside the privacy policy's retention section
    // that is a contradiction between two documents a rider accepts together.
    expect(agreement).not.toMatch(/nothing is deleted automatically/i);
    expect(privacy).toMatch(/and then it is deleted automatically/);
  });

  it("the privacy policy keeps only the last 4 digits of Aadhaar", () => {
    expect(privacy).toMatch(/only the last 4 digits/);
  });

  /**
   * The policy once said the card was photographed "with the number masked" — a
   * statement of fact. Nothing masks it: the rider app never asked for it and
   * the server only re-encodes the image (`rider-documents.service.ts` sniffs the
   * type, strips metadata, writes WebP — no redaction). A rider who photographed
   * the whole card had the full number stored and readable by any admin holding
   * the riders scope, against the same policy. So the policy asks, says what it
   * does and does not do, and an admin is told to reject an unmasked card.
   */
  it("the privacy policy asks the rider to cover the first 8 digits of the Aadhaar, and does not claim the photo is masked", () => {
    expect(privacy).not.toMatch(/with the number masked/i);
    expect(privacy).not.toMatch(/\bmasked\b/i);
    expect(privacy).toMatch(/cover the first 8 digits of your Aadhaar number before you photograph the card/);
  });

  it("the privacy policy says we do not mask the Aadhaar photograph, so a whole number in one is kept as it shows, and may be sent back", () => {
    expect(privacy).toMatch(/We do not mask the photograph for you/);
    expect(privacy).toMatch(/our team may ask you to take it again/);
  });

  it("the privacy policy says call logs, contacts, messages and the gallery are not collected", () => {
    expect(privacy).toMatch(/call logs/);
    expect(privacy).toMatch(/contacts/);
    expect(privacy).toMatch(/photo gallery/);
    expect(privacy).toMatch(/we do not collect/i);
  });

  it("the privacy policy mentions the government registration portal and the DPDP rights", () => {
    expect(privacy).toMatch(/registration portal for gig and platform workers/);
    expect(privacy).toMatch(/Digital Personal Data Protection Act, 2023/);
    expect(privacy).toMatch(/nominate another person/);
    expect(privacy).toMatch(/withdraw a consent/);
    expect(privacy).toMatch(/We do not sell your personal data/);
  });

  it("the privacy policy shows buyers and kitchens a first name only", () => {
    expect(privacy).toMatch(/Buyers see your first name/);
    expect(privacy).toMatch(/Kitchens see your first name/);
  });
});

describe("what the privacy policy says the downloadable copy holds (section 7)", () => {
  /**
   * `GET /rider/me/export` is the copy. The policy describes it, so the policy
   * must be read against the file that builds it — not against a memory of what
   * it held in round two. Every top-level section of the export has to be named
   * in section 7, every exclusion the export lists in its own `notIncluded` has
   * to be admitted there, and neither list may grow on the server without this
   * spec failing until the text says so.
   */
  const mapper = read("../server/src/rider/rider-export.mapper.ts");

  /** The blocks between the heading numbered `n` and the next heading. */
  function sectionBlocks(doc: RiderLegalDoc, n: number): PolicyBlock[] {
    const start = doc.blocks.findIndex((block) => block.kind === "h2" && block.text.startsWith(`${n}. `));
    if (start < 0) throw new Error(`no section ${n}`);
    const rest = doc.blocks.slice(start + 1);
    const next = rest.findIndex((block) => block.kind === "h2");
    return next < 0 ? rest : rest.slice(0, next);
  }

  const section7 = sectionBlocks(RIDER_PRIVACY, 7);
  const section7Text = textOf(section7).join("\n");
  const paragraphs = section7.flatMap((block) => (block.kind === "p" ? [block.text] : []));
  const contents = paragraphs.find((text) => text.startsWith("The copy you can download in the app holds")) ?? "";
  const leftOut = paragraphs.find((text) => text.startsWith("The copy does not hold")) ?? "";

  /** The top-level keys of the object `mapRiderExport` returns, in order. */
  function exportSections(): string[] {
    const source = stripComments(mapper);
    const start = source.indexOf("return {", source.indexOf("export function mapRiderExport"));
    if (start < 0) throw new Error("mapRiderExport's return not found");
    // Top level is four spaces in; everything nested is deeper.
    return [...source.slice(start).matchAll(/^ {4}([A-Za-z]+):/gm)].map((match) => match[1]);
  }

  /** How the policy names each export section. `null` = not a category of data (metadata, or the list of exclusions). */
  const SECTION_PHRASES: Record<string, RegExp[] | null> = {
    generatedAt: null,
    notIncluded: null,
    profile: [/your profile/],
    consents: [/your consents/],
    documents: [/the status of each document you uploaded/],
    jobs: [/your deliveries \(with the areas only, never a buyer’s or a kitchen’s address\)/],
    proofs: [/when each pickup and drop-off photo was taken/],
    location: [/the last position the app saw/, /a summary of your location trail: how many points we hold, and from when to when/],
    cashEntries: [/your cash entries/],
    deposits: [/\bdeposits\b/],
    payouts: [/\bpayouts\b/],
    sosEvents: [/your SOS alerts with the position the app had when you sent each one/],
    supportTickets: [/your support tickets/],
    devices: [/the phones registered for notifications \(with the app version each runs and when each was last seen\)/],
  };

  it("names every section the export carries, and the export carries no section the policy has not been checked against", () => {
    const sections = exportSections();
    // The keys we know, in the order the server builds them: a change here is a change to the copy.
    expect(sections).toEqual([
      "generatedAt",
      "profile",
      "consents",
      "documents",
      "jobs",
      "proofs",
      "location",
      "cashEntries",
      "deposits",
      "payouts",
      "sosEvents",
      "supportTickets",
      "devices",
      "notIncluded",
    ]);
    const unmapped = sections.filter((name) => !(name in SECTION_PHRASES));
    expect({ unmappedExportSections: unmapped }).toEqual({ unmappedExportSections: [] });
    for (const name of sections) {
      for (const phrase of SECTION_PHRASES[name] ?? []) {
        expect({ section: name, phrase: phrase.source, found: phrase.test(contents) }).toEqual({
          section: name,
          phrase: phrase.source,
          found: true,
        });
      }
    }
  });

  /**
   * The export's own list of what it cannot hold. Each sentence is matched on
   * how it opens; the policy's row says how section 7 admits it.
   */
  const EXCLUSIONS: Array<{ opens: RegExp; admitted: RegExp }> = [
    {
      opens: /^The photographs you uploaded for your identity and licence checks/,
      admitted: /photographs of yourself and your documents that you uploaded for verification/,
    },
    { opens: /^The photographs taken at pickup and at the door/, admitted: /the photos you took at pickup and drop-off/ },
    { opens: /^Your location history/, admitted: /does not hold the location trail itself/ },
    {
      opens: /^Anything about the buyers you delivered to/,
      admitted: /names, contact details and addresses of the buyers and kitchens you delivered for/,
    },
    {
      opens: /^The notification tokens for your devices/,
      admitted: /notification tokens for your phones are left out too, because a token works like a password/,
    },
  ];

  function serverExclusions(): string[] {
    const body = /const NOT_INCLUDED = \[([\s\S]*?)\n\];/.exec(mapper)?.[1] ?? "";
    return [...body.matchAll(/^\s+'((?:[^'\\]|\\.)*)',?$/gm)].map((match) => match[1]);
  }

  it("admits every exclusion the export lists in its own notIncluded, and the export lists no other", () => {
    const listed = serverExclusions();
    expect(listed).toHaveLength(EXCLUSIONS.length);
    EXCLUSIONS.forEach((row, index) => {
      expect({ export: listed[index]?.slice(0, 50), opensAsExpected: row.opens.test(listed[index] ?? "") }).toEqual({
        export: listed[index]?.slice(0, 50),
        opensAsExpected: true,
      });
      expect({ admitted: row.admitted.source, found: row.admitted.test(leftOut) }).toEqual({
        admitted: row.admitted.source,
        found: true,
      });
    });
  });

  it("says the full location trail and the photographs of documents are available on request through support", () => {
    expect(leftOut).toMatch(/Both are available on request: ask through support in the app, or write to \{\{supportEmail\}\}\./);
    // "Both" must still be those two things: they are named in the sentence before it.
    expect(leftOut.indexOf("the location trail itself")).toBeGreaterThan(-1);
    expect(leftOut.indexOf("Both are available")).toBeGreaterThan(leftOut.indexOf("uploaded for verification"));
  });

  it("does not promise the trail, the document photographs or the proof photos as part of the copy, and does not call it everything", () => {
    expect(contents).not.toMatch(/location trail itself|photographs of yourself|photos you took|\ball\b|\bevery(thing)?\b|complete|full/i);
    expect(contents).toMatch(/^The copy you can download in the app holds /);
    // A "summary" is the whole of what the copy says about the trail.
    expect(contents).toMatch(/a summary of your location trail/);
  });

  it("puts what the copy holds, then what it leaves out, ahead of the erasure paragraph — and does not lose that one", () => {
    expect(paragraphs.slice(-3)).toEqual([
      contents,
      leftOut,
      expect.stringMatching(/^Some records cannot be erased on request because the law requires us to keep them\./),
    ]);
    expect(contents).not.toBe("");
    expect(leftOut).not.toBe("");
  });

  it("says where the copy comes from in the rights list, and that the paragraphs after it describe it", () => {
    expect(section7Text).toMatch(/You can download a copy of your data in the app, which the next two paragraphs describe, or ask us for it;/);
  });
});

/**
 * Source with the *text* of every string and template literal emptied, so a
 * scan sees identifiers and not the prose in a message ("open the app for the
 * pickup details" is not a read of `pickupDetails`). What a template
 * interpolates is code, so `${job.pickupAddress}` is kept: blanking the whole
 * literal would hide exactly the leak this exists to find.
 */
function blankStrings(source: string): string {
  let out = "";
  let i = 0;
  const skipQuoted = (quote: string): void => {
    i += 1;
    while (i < source.length && source[i] !== quote) i += source[i] === "\\" ? 2 : 1;
    i += 1;
    out += '""';
  };
  const template = (): void => {
    i += 1;
    out += '""';
    while (i < source.length && source[i] !== "`") {
      if (source[i] === "\\") i += 2;
      else if (source[i] === "$" && source[i + 1] === "{") {
        const inner = balanced(source, i + 1);
        out += ` (${blankStrings(inner)}) `;
        i += inner.length + 3;
      } else i += 1;
    }
    i += 1;
  };
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"') skipQuoted(ch);
    else if (ch === "`") template();
    else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** The text between the balanced brackets that open at `openIndex` (which must point at the opener). */
function balanced(source: string, openIndex: number): string {
  const open = source[openIndex];
  const close = open === "(" ? ")" : open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    if (source[i] === open) depth += 1;
    else if (source[i] === close) {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
  }
  throw new Error(`unbalanced ${open} at ${openIndex}`);
}

/** Every argument list of `needle(` in a source, e.g. each `deliveryProof.create(…)`. */
function callArguments(source: string, needle: string): string[] {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(`${needle}(`, from);
    if (at < 0) return found;
    found.push(balanced(source, at + needle.length));
    from = at + needle.length;
  }
}

/** The body of `export function name(...) {…}` — these mappers declare no return type, so the first `{` after the parameters is the body. */
function functionBody(source: string, name: string): string {
  const at = source.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`no function ${name}`);
  const paramsOpen = source.indexOf("(", at);
  const afterParams = paramsOpen + balanced(source, paramsOpen).length + 2;
  return balanced(source, source.indexOf("{", afterParams));
}

/** The blocks between the heading numbered `n` and the next heading, as text. */
function sectionText(doc: RiderPage, n: number): string {
  const start = doc.blocks.findIndex((block) => block.kind === "h2" && block.text.startsWith(`${n}. `));
  if (start < 0) throw new Error(`no section ${n}`);
  const rest = doc.blocks.slice(start + 1);
  const next = rest.findIndex((block) => block.kind === "h2");
  return textOf(next < 0 ? rest : rest.slice(0, next)).join("\n");
}

describe("what the privacy policy no longer says — location recorded with a photo, and location used for order status", () => {
  const privacy = allText(RIDER_PRIVACY).join("\n");

  /**
   * Each of these was in the draft and was not true: the server records no
   * position with a delivery photo, and buyers see no position at all. They are
   * asserted on the exact words removed, so putting a sentence back fails here
   * and not in a Play review.
   */
  it.each([
    ["the location recorded with a proof photo", /the location recorded with them/i],
    ["\"when and where\" a photo was taken", /when and where/i],
    ["\"where you arrived\" (the record keeps a time, not a place)", /where you arrived/i],
    ["showing buyers the status of their order as a use of location", /show buyers the status of their order/i],
    ["nearby orders as the whole of what location is for", /to offer you nearby orders/i],
  ])("does not say %s", (_what, phrase) => {
    expect(privacy).not.toMatch(phrase);
  });

  it("does not claim a position is recorded with a delivery photo, in either word order", () => {
    // "the location recorded with them" and "photos … and the location" — the two shapes the old claim took.
    for (const text of allText(RIDER_PRIVACY)) {
      expect(text).not.toMatch(/\b(location|position|place)\b[^.;]*\b(recorded|taken|stored|kept|saved) with (them|it|the photos?)\b/i);
      expect(text).not.toMatch(/\b(photos?|photographs?)\b[^.;:,]*\b(with|and) (the |their )?(location|position|place)\b/i);
    }
  });

  it("the code agrees: no delivery proof is created with a position, so the policy may not say one is kept", () => {
    const service = blankStrings(stripComments(read("../server/src/rider/rider-jobs.service.ts")));
    const creates = callArguments(service, "deliveryProof.create");
    // pickupPhoto, dropPhoto and failedPhoto. A fourth means somebody added a path: read it.
    expect(creates.length).toBeGreaterThanOrEqual(3);
    for (const call of creates) {
      // `lat: …` and the camelCase forms (`dropLat`, `arrivalLng`) — a substring match on "lat" alone would trip on "relation".
      expect(call).not.toMatch(/\b(lat|lng|latitude|longitude)\b/i);
      expect(call).not.toMatch(/[a-z](Lat|Lng)\b/);
    }
  });

  it("the export names when a proof photo was taken and no longer where — its section is checked against the mapper's own field", () => {
    const paragraphs = textOf(RIDER_PRIVACY.blocks);
    const contents = paragraphs.find((text) => text.startsWith("The copy you can download in the app holds")) ?? "";
    expect(contents).toMatch(/when each pickup and drop-off photo was taken/);
    expect(contents).not.toMatch(/where/i);
  });
});

describe("what the privacy policy says location is used for, and who sees it (sections 2 and 5)", () => {
  const section2 = sectionText(RIDER_PRIVACY, 2);
  const section5 = sectionText(RIDER_PRIVACY, 5);
  const locationBullet = section2.split("\n").find((line) => line.startsWith("Your precise location")) ?? "";

  it("lists the four uses the code makes of it, in the words of the code", () => {
    expect(locationBullet).toMatch(/to decide which deliveries to offer you, based on how near you are to the pickup and which delivery area you are in/);
    expect(locationBullet).toMatch(/to check that you are at the kitchen or at the drop-off address when you tap Arrived/);
    expect(locationBullet).toMatch(/to attach your position to an SOS alert/);
    expect(locationBullet).toMatch(/a member of our team can see the route of a delivery if something goes wrong/);
  });

  it("keeps the two promises the older tests pin: only while online or on a delivery, and it stops when you go offline", () => {
    expect(locationBullet).toMatch(/only while you are online or on a delivery/);
    expect(locationBullet).toMatch(/it stops when you go offline/);
  });

  it("says buyers and kitchens do not see the location, and names the staff who do", () => {
    expect(locationBullet).toMatch(/Buyers and kitchens do not see your location\./);
    expect(section5).toMatch(/Homekrafted staff who dispatch orders and handle safety alerts can see your location: the route of a delivery, and the position that comes with an SOS alert\. Buyers and kitchens cannot see it\./);
  });

  it("the code agrees on each use: dispatch ranks by distance and area, an SOS takes the sent or newest fresh position, a staff read is one delivery's pings", () => {
    const dispatch = blankStrings(stripComments(read("../server/src/rider/dispatch.ts")));
    expect(dispatch).toMatch(/distanceKm\(pickup/);
    expect(dispatch).toMatch(/\binZone\b/);
    const sos = blankStrings(stripComments(read("../server/src/rider/sos.ts")));
    expect(sos).toMatch(/return sent \?\? freshPing \?\? null/);
    const deliveries = blankStrings(stripComments(read("../server/src/admin/riders/deliveries.service.ts")));
    expect(deliveries).toMatch(/riderLocationPing\.findMany\(\{ where: \{ jobId: id \}/);
    const jobs = blankStrings(stripComments(read("../server/src/rider/rider-jobs.service.ts")));
    expect(jobs).toMatch(/distanceMetres\(\{ lat: dto\.lat, lng: dto\.lng \}, \{ lat: job\.pickupLat/);
    expect(jobs).toMatch(/distanceMetres\(\{ lat: dto\.lat, lng: dto\.lng \}, \{ lat: job\.dropLat/);
  });

  it("the code agrees that no buyer or kitchen surface carries a position", () => {
    const mapper = blankStrings(stripComments(read("../server/src/rider/rider-jobs.mapper.ts")));
    for (const name of ["mapDeliveryForBuyer", "mapDeliveryForSeller"]) {
      const body = functionBody(mapper, name);
      // Found the right function, so "no hit" is an answer and not an empty scan.
      expect({ name, found: /\bstatus: job\.status\b/.test(body) }).toEqual({ name, found: true });
      // No word boundary before the match: `riderLat` and `lastLng` are the shapes a leak would take.
      expect({ name, hit: /lat|lng|location|ping|position/i.test(body) }).toEqual({ name, hit: false });
    }
  });

  it("the SOS record says what the position is: the one the app sends, else the newest recent one", () => {
    expect(sectionText(RIDER_PRIVACY, 2)).toMatch(/with your position: the one the app sends with the alert or, if it has none, your most recent position if that is recent/);
    // The old sentence promised the position "the app had at that moment" — not what the server stores.
    expect(sectionText(RIDER_PRIVACY, 2)).not.toMatch(/the location the app had at that moment/);
  });
});

describe("what the privacy policy says about the notification token (R6a)", () => {
  const section2 = sectionText(RIDER_PRIVACY, 2);
  const section3 = sectionText(RIDER_PRIVACY, 3);
  const section5 = sectionText(RIDER_PRIVACY, 5);
  const section6 = sectionText(RIDER_PRIVACY, 6);
  const tokenBullet = section2.split("\n").find((line) => line.startsWith("If you allow notifications")) ?? "";

  it("says what it is, that it needs the permission, what it is used for and that Google's Firebase Cloud Messaging delivers it", () => {
    expect(tokenBullet).toMatch(/a notification token for each phone you use the app on, with the app version and when the phone was last seen/);
    expect(tokenBullet).toMatch(/we use it only to send you delivery offers, and alerts when a delivery is assigned to you or cancelled/);
    expect(tokenBullet).toMatch(/Google’s Firebase Cloud Messaging delivers these notifications/);
    expect(tokenBullet).toMatch(/The token is not shown to anyone\./);
    expect(section3).toMatch(/to send you notifications about delivery offers, and about deliveries assigned to you or cancelled/);
  });

  it("names Google among the people who see the data, and says what Firebase itself collects", () => {
    expect(section5).toMatch(/Google, whose Firebase Cloud Messaging service delivers our notifications to your phone/);
    expect(section5).toMatch(/creates its own identifier for the app on your phone and collects the app version and technical details about the phone/);
  });

  it("says when the token is removed — on sign-out, when the engagement ends, or when Google says it is dead — and that a failed sign-out leaves it", () => {
    expect(section6).toMatch(/The notification token for each of your phones: until you sign out of the app on that phone, until your engagement with us ends, or until Google tells us the token no longer works\./);
    expect(section6).toMatch(/If your phone cannot reach us when you sign out, the token stays until one of the other two happens\./);
    // A retention period is printed only where a job deletes on that schedule: no period for the token.
    expect(section6.match(/\b\d+[- ]days?\b/gi)).toEqual(["30 days"]);
  });

  it("the notification text is checked against the builders: no address, name, phone, amount or delivery code can reach it", () => {
    const builders = blankStrings(stripComments(read("../server/src/rider/rider-push.ts")));
    // The scan saw the three builders and what they interpolate, so "clean" is an answer and not an empty scan.
    expect(builders).toMatch(/function buildOfferPush[\s\S]*function buildAssignedPush[\s\S]*function buildCancelledPush/);
    expect(builders).toMatch(/\bjobNumber\b/);
    expect(builders).not.toMatch(/pickup|drop|phone|address|vendor|recipient|buyer|kitchen|deliveryOtp|codAmount|totalPay|fullName/i);
  });

  it("the code agrees on removal: sign-out hands the token back, deactivation deletes the rider's devices, a dead token is deleted", () => {
    const signOut = stripComments(read("../rider/src/push/signOut.ts"));
    expect(signOut).toMatch(/unregisterDevice\(/);
    const riders = blankStrings(stripComments(read("../server/src/admin/riders/riders.service.ts")));
    expect(riders).toMatch(/riderDevice\.deleteMany\(\{ where: \{ riderId: id \} \}\)/);
    const push = blankStrings(stripComments(read("../server/src/rider/rider-push.service.ts")));
    expect(push).toMatch(/isDeadRegistration\(result\)/);
    expect(push).toMatch(/riderDevice\.deleteMany\(/);
  });

  it("the code agrees that no route returns the token and the export never reads it", () => {
    const device = blankStrings(stripComments(read("../server/src/rider/rider-device.service.ts")));
    expect(device.match(/return \{[^}]*\}/g)).toEqual(["return { registered: true }", "return { removed: result.count > 0 }"]);
    for (const [file, anchor] of [
      ["rider-export.service.ts", /riderDevice\.findMany/],
      ["rider-export.mapper.ts", /ExportDevice/],
    ] as const) {
      const source = blankStrings(stripComments(read(`../server/src/rider/${file}`)));
      expect({ file, scanned: anchor.test(source) }).toEqual({ file, scanned: true });
      expect({ file, readsToken: /\btoken\b/i.test(source) }).toEqual({ file, readsToken: false });
    }
  });

  it("the app registers only with the notification permission granted, and never asks for it there", () => {
    const register = stripComments(read("../rider/src/push/register.ts"));
    expect(register).toMatch(/permission !== "granted"\) return \{ status: "skipped", reason: "no_permission" \}/);
    expect(register).not.toMatch(/requestPermissionsAsync|requestNotificationPermission/);
  });
});

describe("what the privacy policy says about withdrawing a consent, and about protecting data (sections 4 and 9)", () => {
  const section4 = sectionText(RIDER_PRIVACY, 4);
  const section9 = sectionText(RIDER_PRIVACY, 9);

  it("says honestly that the app has no button for it, that support or email is the way, and that going offline stops location at once", () => {
    expect(section4).toMatch(/You can withdraw a consent at any time\. The app has no button for it: ask through support in the app, or write to \{\{supportEmail\}\}\./);
    expect(section4).toMatch(/Going offline in the app stops your location being collected straight away, unless you are in the middle of a delivery\./);
  });

  it("the code agrees: the app stops the location service on going offline, the server drops a ping from a rider who is not online, and a rider cannot go offline mid-delivery", () => {
    const duty = stripComments(read("../rider/src/duty/useDuty.ts"));
    expect(duty).toMatch(/stopBackgroundLocation\(\)/);
    const server = blankStrings(stripComments(read("../server/src/rider/rider-duty.service.ts")));
    expect(server).toMatch(/!rider\.isOnline/);
    expect(server).toMatch(/accepted: 0/);
    expect(server).toMatch(/if \(activeJob\)/);
  });

  it("says nothing about encryption at rest — only the encrypted connection, which is all anything here can vouch for", () => {
    expect(section9).toMatch(/Data travels between your phone and our servers over encrypted connections\./);
    for (const text of allText(RIDER_PRIVACY)) {
      expect(text).not.toMatch(/\bat rest\b|encrypted (database|storage|disk|on our)|stored encrypted|encrypt(ed|ion) (of|for) (your )?(data|documents)|AES/i);
    }
  });
});

describe("the account-deletion page (R6a) — the page Google Play asks for", () => {
  const page = RIDER_DELETE_ACCOUNT;
  const text = allText(page);
  const joined = text.join("\n");
  const strings = read("../rider/src/i18n/strings.ts");

  it("exists at /rider/delete-account, builds its own metadata, is indexable and is a page, not a third document", () => {
    expect(page.path).toBe("/rider/delete-account");
    expect(page.path).toBe(RIDER_DELETE_ACCOUNT_PATH);
    expect(page.slug).toBe("delete-account");
    expect(pageExists(page.path)).toBe(true);
    expect(RIDER_LEGAL_DOCS.map((doc) => doc.path)).not.toContain(page.path);
    expect(RIDER_PRIVACY_PATH).toBe(RIDER_PRIVACY.path);
    const source = stripComments(read("app/rider/delete-account/page.tsx"));
    expect(source).toMatch(/pageMetadata\s*\(/);
    expect(source).toContain("path: RIDER_DELETE_ACCOUNT.path");
    expect(source).not.toMatch(/noindex/);
    expect(source).toMatch(/<RiderLegalDocument doc=\{RIDER_DELETE_ACCOUNT\} \/>/);
  });

  it("names the app at the top: the title and the opening paragraph say Homekrafted Rider", () => {
    expect(page.title).toBe("Delete your Homekrafted Rider account");
    expect(page.lead).toMatch(/Homekrafted Rider app/);
    expect(page.lead).toMatch(/\{\{legalName\}\} operates/);
  });

  it("has a search description of at most 160 characters and a numbered set of sections", () => {
    expect(page.description.length).toBeGreaterThan(0);
    expect(page.description.length).toBeLessThanOrEqual(160);
    const headings = page.blocks.flatMap((block) => (block.kind === "h2" ? [block.text] : []));
    expect(headings).toEqual([
      "1. Ask in the app",
      "2. Ask without the app",
      "3. Before you ask",
      "4. What happens after you ask",
      "5. What we keep",
      "6. Questions and complaints",
    ]);
    expect(riderLegalSections(page).map((section) => section.id)).toEqual(headings.map((_h, index) => `section-${index + 1}`));
  });

  it("prints no version and no effective date: nobody accepts this page", () => {
    expect(page.version).toBeUndefined();
    expect(page.effectiveDate).toBeUndefined();
    const renderer = stripComments(read("components/rider-legal/RiderLegalDocument.tsx"));
    expect(renderer).toMatch(/doc\.version && doc\.effectiveDate/);
    for (const doc of RIDER_LEGAL_DOCS) expect({ slug: doc.slug, version: doc.version }).toEqual({ slug: doc.slug, version: expect.any(String) });
  });

  it("carries the draft marker in its source, and none of its words in what a rider reads", () => {
    for (const file of ["agreement.ts", "privacy.ts", "delete-account.ts"]) {
      expect({ file, marked: /Draft — requires legal review/.test(read(`lib/rider-legal/${file}`)) }).toEqual({ file, marked: true });
    }
    expect(joined).not.toMatch(/requires legal review|draft/i);
  });

  it("gives the in-app path in the app's own words — every label is a string the app defines", () => {
    // Account tab → Your data → Delete my account → (reason, optional) → Yes, request deletion.
    expect(strings).toMatch(/"tabs\.account": \{ en: "Account"/);
    expect(strings).toMatch(/"data\.title": \{ en: "Your data"/);
    expect(strings).toMatch(/"data\.deleteTitle": \{ en: "Delete my account"/);
    expect(strings).toMatch(/"data\.deleteButton": \{ en: "Delete my account"/);
    expect(strings).toMatch(/"data\.confirmRequest": \{ en: "Yes, request deletion"/);
    expect(strings).toMatch(/"data\.reasonLabel": \{ en: "Why are you leaving\? \(optional\)"/);
    expect(strings).toMatch(/"data\.copyButton": \{ en: "Get a copy of my data"/);
    const steps = joined;
    expect(steps).toMatch(/open the Account tab, then Your data;/);
    expect(steps).toMatch(/press Delete my account;/);
    expect(steps).toMatch(/say why you are leaving \(this is optional\), and press Yes, request deletion\./);
    expect(steps).toMatch(/get a copy of your data before you ask/);
    // The screen the path leads to is where the app renders the request, in the route the strings' Account tab opens.
    expect(existsSync(join(CLIENT_ROOT, "..", "rider", "app", "(app)", "account", "data.tsx"))).toBe(true);
  });

  it("says what follows in the app's own words: offline at once, a member of the team completes it, some records are kept, and the rider can cancel", () => {
    expect(strings).toMatch(/you'll go offline straight away and won't get new orders\. An admin then completes the request\. Some records we are required to keep will be retained\./);
    expect(strings).toMatch(/You can cancel the request here until an admin completes it\./);
    expect(joined).toMatch(/You go offline straight away\. You are not offered new deliveries and cannot go online while the request is open\./);
    expect(joined).toMatch(/A member of our team completes the request\./);
    expect(joined).toMatch(/Some records have to be kept for as long as the law requires\. We will tell you which ones, and why\./);
    expect(joined).toMatch(/Until we have completed it, you can cancel the request in the app, in the same place, and ride again\./);
  });

  it("says how to ask without the app: write to the support address, by token, and give the phone number the account uses", () => {
    expect(sectionText(page, 2)).toMatch(/write to \{\{supportEmail\}\}\. Say that you want your Homekrafted Rider account deleted, and give the phone number the account uses, so that we can find it\./);
  });

  it("states the prerequisites as the server states them — each clause's key words are in the server's sentence and on the page", () => {
    const refusal = read("../server/src/rider/deletion-request.ts");
    const section3 = sectionText(page, 3);
    const clauses: Array<[string, string]> = [
      ["a delivery in progress", "finish it, or ask support to reassign it"],
      ["cash you owe", "deposit it, or let it come out of your next payout"],
      ["an account in credit", "ask support to settle it"],
      ["a deposit being checked", "still being checked"],
      ["a payout waiting", "still waiting to be paid to you"],
    ];
    for (const [what, phrase] of clauses) {
      expect({ what, server: refusal.includes(phrase), page: section3.includes(phrase) }).toEqual({ what, server: true, page: true });
    }
    expect(refusal).toMatch(/You have a delivery in progress/);
    expect(section3).toMatch(/you have a delivery in progress:/);
    expect(refusal).toMatch(/You still owe Homekrafted/);
    expect(section3).toMatch(/you owe Homekrafted cash that you collected:/);
    expect(section3).toMatch(/We do not act on a request while any of these is open\. The app tells you which one it is when you ask, and you can ask again once it is settled:/);
    expect(refusal).toMatch(/Then ask again\./);
    // The four the agreement's section 12 already names.
    expect(joined).toMatch(/a delivery in progress/);
    expect(joined).toMatch(/cash deposit/);
    expect(joined).toMatch(/payout/);
  });

  it("names the 30-day trail as the only period, tied to the constant the server deletes at, and promises no timeline", () => {
    const days = /export const PING_RETENTION_DAYS\s*=\s*(\d+)/.exec(stripComments(read("../server/src/rider/location-retention.service.ts")))?.[1];
    expect(days).toBe("30");
    const periods = text.flatMap((line) => [...line.matchAll(/\b\d+[- ]days?\b/gi)].map((match) => ({ period: match[0].toLowerCase(), line })));
    expect(periods.map((entry) => entry.period)).toEqual([`${days} days`]);
    expect(periods[0].line).toMatch(/^The trail of location points the app records while you are online or on a delivery is deleted automatically after 30 days, whether or not you ask us to delete your account\.$/);
    // Nothing about how fast a request is handled — that is an open owner decision.
    // The trail sentence is the one duration; it is checked exactly above, so it is left out of the sweep for others.
    for (const line of text.filter((entry) => !entry.startsWith("The trail of location points"))) {
      expect(line).not.toMatch(/\b(within|in|takes?|under|just|after)\s+(a|an|one|two|three|four|five|six|seven|ten|\d+)\s+(business |working )?(minute|hour|day|week|month)s?\b/i);
      expect(line).not.toMatch(/\b(promptly|quickly|shortly|soon|as soon as|without delay|at once|instant|instantly|immediate|immediately|overnight|same[- ]day|working days?|business days?)\b/i);
    }
  });

  it("promises no approval, earnings, identity check, erasure timetable or guarantee — those are open decisions", () => {
    for (const line of text) {
      expect(line).not.toMatch(/approv/i);
      expect(line).not.toMatch(/\b(earn|earning|salary|income|bonus)\b/i);
      expect(line).not.toMatch(/guarantee/i);
      expect(line).not.toMatch(/\b(verify|verified|verification|identity|proof of identity|id proof|otp|one-time)\b/i);
      expect(line).not.toMatch(/\b(permanently|irreversibl\w+|immediately erased|wiped|purged|destroyed)\b/i);
    }
  });

  it("never carries a fill-in tag, states no currency amount, hardcodes no email address and contains only numerals something backs", () => {
    for (const line of text) {
      expect(line).not.toMatch(/\[INSERT/i);
      expect(line).not.toMatch(/TO BE FILLED/i);
      expect(line).not.toMatch(/\blorem\b/i);
      expect(line).not.toMatch(CURRENCY);
      const body = line.replace(/^\d+\.\s/, "");
      for (const match of body.matchAll(/\d+/g)) expect({ numeral: match[0], line: body.slice(0, 60) }).toEqual({ numeral: "30", line: body.slice(0, 60) });
      for (const part of splitRiderText(line)) {
        if (part.type === "text") expect(part.value).not.toContain("{{");
        expect(part.type).not.toBe("email");
      }
    }
  });

  it("every {{token}} it uses resolves: the company tokens to a real value, the link tokens to a page that exists", () => {
    const used = new Set<string>();
    for (const line of text) for (const part of splitRiderText(line)) if (part.type === "token") used.add(part.name);
    expect([...used].sort()).toEqual(["grievanceEmail", "legalName", "privacyLink", "supportEmail"]);
    for (const name of used) {
      if (isRiderLinkToken(name as never)) {
        const link = RIDER_LINK_TOKENS[name as keyof typeof RIDER_LINK_TOKENS];
        expect({ name, exists: pageExists(link.href) }).toEqual({ name, exists: true });
      } else {
        const value = LEGAL_ENTITY[name as "supportEmail" | "grievanceEmail" | "legalName"];
        // A placeholder would print "not published yet" on a page Play's reviewer opens.
        expect({ name, value: typeof value === "string" && value.trim() !== "" && value !== "TO BE FILLED" }).toEqual({ name, value: true });
      }
    }
  });

  it("points at the privacy policy for what is kept, and says no more about it than the privacy draft does", () => {
    expect(sectionText(page, 5)).toMatch(/Some records cannot be erased on request because the law requires us to keep them\. The \{\{privacyLink\}\} says what we collect about riders and how long we keep it\./);
    expect(sectionText(RIDER_PRIVACY, 7)).toMatch(/Some records cannot be erased on request because the law requires us to keep them\. We will tell you which ones, and why\./);
  });

  it("is registered everywhere the two documents are: the crawler and human sitemaps, public-routes (the axe gate), and not robots' disallow list", () => {
    expect(RIDER_PUBLIC_PATHS).toContain(page.path);
    expect(RIDER_SITEMAP_GROUP.links).toContainEqual({ label: page.title, href: page.path });
    const publicRoutes = read("../e2e/tests/public-routes.ts");
    // Any quoted path: the rider ones sit in a flag-gated spread (lib/rider-flag.ts).
    const listed = [...stripComments(publicRoutes).matchAll(/'(\/[^']*)'/g)].map((match) => match[1]);
    expect(listed).toContain("/rider/delete-account");
    // Every rider route the sitemap lists is one the axe gate walks.
    for (const path of RIDER_PUBLIC_PATHS) expect({ path, gated: listed.includes(path) }).toEqual({ path, gated: true });
  });

  it("is a page in the rider documents' own frame — the renderer, its tokens and the same chrome — and the banner about unpublished business details is only for pages that print them", () => {
    const renderer = stripComments(read("components/rider-legal/RiderLegalDocument.tsx"));
    expect(renderer).toMatch(/const showsBusinessDetails = doc\.blocks\.some\(\(block\) => block\.kind === "officer"\)/);
    expect(renderer).toMatch(/const missing = showsBusinessDetails \? missingDetails\(\) : \[\]/);
    // The two documents have an officer block, so their banner is unchanged.
    for (const doc of RIDER_LEGAL_DOCS) expect(doc.blocks.some((block) => block.kind === "officer")).toBe(true);
    expect(page.blocks.some((block) => block.kind === "officer")).toBe(false);
  });
});

describe("the link tokens (R6a)", () => {
  it("{{deleteAccountLink}} and {{privacyLink}} are their own tokens between runs of text", () => {
    expect(splitRiderText("on our “{{deleteAccountLink}}” page, and")).toEqual([
      { type: "text", value: "on our “" },
      { type: "token", name: "deleteAccountLink" },
      { type: "text", value: "” page, and" },
    ]);
    expect(splitRiderText("The {{privacyLink}} says")).toEqual([
      { type: "text", value: "The " },
      { type: "token", name: "privacyLink" },
      { type: "text", value: " says" },
    ]);
  });

  it("a link token beside the client's tokens does not swallow them", () => {
    expect(splitRiderText("{{privacyLink}} or {{supportEmail}} or {{legalName}}")).toEqual([
      { type: "token", name: "privacyLink" },
      { type: "text", value: " or " },
      { type: "token", name: "supportEmail" },
      { type: "text", value: " or " },
      { type: "token", name: "legalName" },
    ]);
  });

  it("an unknown token is still left visible, next to a known one", () => {
    expect(splitRiderText("{{deleteAccountLink}} {{oops}}")).toEqual([
      { type: "token", name: "deleteAccountLink" },
      { type: "text", value: " {{oops}}" },
    ]);
  });

  it("each points at a route that exists, and reads as that page's own title, so the sentence and its page cannot drift", () => {
    expect(RIDER_LINK_TOKENS.deleteAccountLink).toEqual({ href: RIDER_DELETE_ACCOUNT.path, text: RIDER_DELETE_ACCOUNT.title });
    expect(RIDER_LINK_TOKENS.privacyLink).toEqual({ href: RIDER_PRIVACY.path, text: RIDER_PRIVACY.title });
    for (const link of Object.values(RIDER_LINK_TOKENS)) expect(pageExists(link.href)).toBe(true);
  });

  it("only the two names are link tokens", () => {
    expect(isRiderLinkToken("deleteAccountLink")).toBe(true);
    expect(isRiderLinkToken("privacyLink")).toBe(true);
    expect(isRiderLinkToken("supportEmail")).toBe(false);
    expect(isRiderLinkToken("legalName")).toBe(false);
    expect(isRiderLinkToken("toString" as never)).toBe(false);
  });

  it("the privacy policy links to the deletion page from its data-rights section, once, and nowhere else", () => {
    const uses = allText(RIDER_PRIVACY).filter((line) => line.includes("{{deleteAccountLink}}"));
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatch(/^ask us to erase your data\. You can ask us to close your account in the app, or without the app on our “\{\{deleteAccountLink\}\}” page, and a member of our team handles the request\./);
    expect(sectionText(RIDER_PRIVACY, 7)).toContain("{{deleteAccountLink}}");
    expect(allText(RIDER_AGREEMENT).join("\n")).not.toContain("{{deleteAccountLink}}");
  });

  it("the renderer turns a link token into a next/link to its route, and everything else as before", () => {
    const source = stripComments(read("components/rider-legal/RiderText.tsx"));
    expect(source).toMatch(/import Link from "next\/link"/);
    expect(source).toMatch(/isRiderLinkToken\(part\.name\)/);
    expect(source).toMatch(/<Link key=\{index\} href=\{link\.href\}>/);
    expect(source).toMatch(/href=\{`mailto:\$\{value\}`\}/);
  });
});

describe("the recruitment page's words", () => {
  const text = recruitmentText();

  it("promise no earnings, no \"guaranteed\" anything and no \"zero commission\"", () => {
    for (const line of text) {
      expect(line).not.toMatch(CURRENCY);
      expect(line).not.toMatch(/guarantee/i);
      expect(line).not.toMatch(/zero commission|no commission|commission[- ]free/i);
      expect(line).not.toMatch(/\b(earn|earning|salary|income|bonus|per (hour|day|week|month|order|delivery|km))\b/i);
    }
  });

  it("promise no approval time — review is a person reading documents", () => {
    for (const line of text) {
      expect(line).not.toMatch(/\b(within|in|takes?|under|just)\s+(a|an|one|two|three|four|five|\d+)\s+(minute|hour|day|week)s?\b/i);
      expect(line).not.toMatch(/\b(instant|instantly|same[- ]day|overnight|immediate|immediately)\b/i);
    }
  });

  it("make no claim about insurance — it appears only as a document a motor-vehicle rider must hold", () => {
    const mentions = text.filter((line) => /insur/i.test(line));
    expect(mentions).toEqual(["You have the vehicle’s registration certificate and its insurance papers."]);
    for (const line of text) expect(line).not.toMatch(/\b(insured|covered|accident cover|medical cover)\b/i);
  });

  it("contain no numeral but the minimum age", () => {
    const numerals = text.flatMap((line) => [...line.matchAll(/\d+/g)].map((match) => match[0]));
    expect(numerals).toEqual(["18"]);
  });

  it("say the Google Play listing is coming, in words, and carry no store URL", () => {
    expect(RIDE_WITH_US.storeStatus).toBe("Coming to Google Play soon");
    for (const line of text) expect(line).not.toMatch(/https?:|play\.google|apps\.apple|\.apk\b/i);

    // And nothing in the page's own source links to a store either.
    for (const file of ["components/rider-legal/RideWithUs.tsx", "app/rider/page.tsx"]) {
      const source = stripComments(read(file));
      expect({ file, hit: /play\.google|apps\.apple|https?:\/\//i.test(source) }).toEqual({ file, hit: false });
    }
  });

  it("use only tokens `lib/legal.ts` resolves", () => {
    for (const line of text) {
      for (const part of splitRiderText(line)) {
        if (part.type === "text") expect(part.value).not.toContain("{{");
        expect(part.type).not.toBe("email");
      }
    }
  });
});

describe("the rider documents are not the client's, and stay out of its registry", () => {
  it("lib/policies/index.ts never reaches for lib/rider-legal", () => {
    const source = stripComments(read("lib/policies/index.ts"));
    expect(source).not.toMatch(/rider-legal/);
  });

  it("neither document, nor the account-deletion page, is one of the client's sixteen, the footer's links or the client sitemap groups", () => {
    expect(POLICY_DOCS).toHaveLength(16);
    const hrefs = [...FOOTER_COLUMNS, ...SITEMAP_GROUPS].flatMap((column) => column.links.map((link) => link.href));
    for (const path of RIDER_PUBLIC_PATHS) {
      expect(POLICY_DOCS.some((doc) => doc.path === path)).toBe(false);
      expect(hrefs).not.toContain(path);
    }
  });

  it("lib/rider-legal imports nothing from lib/policies but its types, builders and token splitter", () => {
    for (const file of ["types.ts", "tokens.ts", "agreement.ts", "privacy.ts", "recruitment.ts", "delete-account.ts", "index.ts", "versions.ts"]) {
      const source = stripComments(read(`lib/rider-legal/${file}`));
      for (const match of source.matchAll(/from\s*["']@\/lib\/policies(?:\/([^"']+))?["']/g)) {
        expect({ file, from: match[1] }).toEqual({ file, from: expect.stringMatching(/^(types|tokens)$/) });
      }
    }
  });
});

describe("public reachability", () => {
  it("robots.txt disallows none of the four rider routes", () => {
    const rules = robots().rules;
    const disallowed = (Array.isArray(rules) ? rules[0] : rules).disallow as string[];
    for (const path of RIDER_PUBLIC_PATHS) {
      for (const prefix of disallowed) {
        expect({ path, prefix, hit: path.startsWith(prefix) }).toEqual({ path, prefix, hit: false });
      }
    }
  });

  it("no route sits under a prefix the shopper chrome or the location prompt treat as a portal", () => {
    // `/seller` and `/admin` are matched with startsWith in ConsumerChrome and
    // LocationPrompt: a page under them renders with no header or footer.
    for (const path of RIDER_PUBLIC_PATHS) {
      expect(path.startsWith("/seller")).toBe(false);
      expect(path.startsWith("/admin")).toBe(false);
    }
  });

  it("ConsumerChrome and the middleware do not treat /rider as a portal — the pages need the ordinary chrome and no login", () => {
    for (const file of ["components/layout/ConsumerChrome.tsx", "middleware.ts"]) {
      expect({ file, mentionsRider: /["'`]\/rider/.test(stripComments(read(file))) }).toEqual({
        file,
        mentionsRider: false,
      });
    }
  });

  // Off by default (`lib/rider-flag.ts`, 2026-12-18): a hidden fleet must
  // not be advertised to crawlers while its pages answer 404.
  it("the crawler sitemap leaves the four rider routes out while the fleet is switched off", async () => {
    // Mock mode keeps the catalogue reads off the network; the four rider
    // entries are static, so they are present either way — but a failing
    // fetch inside the try would otherwise slow this spec for no reason.
    const previous = process.env.NEXT_PUBLIC_USE_MOCK;
    process.env.NEXT_PUBLIC_USE_MOCK = "true";
    try {
      const urls = (await sitemap()).map((entry) => entry.url);
      for (const path of RIDER_PUBLIC_PATHS) {
        expect(urls.filter((url) => url.endsWith(path))).toHaveLength(0);
      }
      expect(RIDER_PUBLIC_PATHS).toEqual(["/rider", "/rider/terms", "/rider/privacy", "/rider/delete-account"]);
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_USE_MOCK;
      else process.env.NEXT_PUBLIC_USE_MOCK = previous;
    }
  });

  it("the human sitemap page gets a Ride with Homekrafted group, and links only to pages that exist", () => {
    expect(RIDER_SITEMAP_GROUP.title).toBe("Ride with Homekrafted");
    expect(RIDER_SITEMAP_GROUP.links.map((link) => link.href)).toEqual([...RIDER_PUBLIC_PATHS]);
    for (const link of RIDER_SITEMAP_GROUP.links) expect(pageExists(link.href)).toBe(true);
    expect(stripComments(read("app/sitemap/page.tsx"))).toMatch(/RIDER_SITEMAP_GROUP/);
  });

  it("each page builds its metadata through pageMetadata, canonical on its own route", () => {
    const expected: Array<[string, string]> = [
      ["app/rider/page.tsx", "RIDER_HOME_PATH"],
      ["app/rider/terms/page.tsx", "RIDER_AGREEMENT.path"],
      ["app/rider/privacy/page.tsx", "RIDER_PRIVACY.path"],
      ["app/rider/delete-account/page.tsx", "RIDER_DELETE_ACCOUNT.path"],
    ];
    for (const [file, pathExpr] of expected) {
      const source = stripComments(read(file));
      expect(source).toMatch(/pageMetadata\s*\(/);
      expect(source).toContain(`path: ${pathExpr}`);
      // No `noindex`: these are meant to be found.
      expect(source).not.toMatch(/noindex/);
    }
  });

  it("titles carry no brand — the root layout's template appends it", () => {
    for (const doc of RIDER_LEGAL_DOCS) expect(doc.title).not.toMatch(/homekrafted/i);
    expect(stripComments(read("app/rider/page.tsx"))).not.toMatch(/title:\s*["'`][^"'`]*Homekrafted/);
  });
});

describe("formatEffectiveDate", () => {
  it("writes an ISO date as a long date, with no leading zero on the day", () => {
    expect(formatEffectiveDate("2026-09-25")).toBe("25 September 2026");
    expect(formatEffectiveDate("2026-01-05")).toBe("5 January 2026");
    expect(formatEffectiveDate("2027-12-31")).toBe("31 December 2027");
  });

  it("hands back anything that is not a real YYYY-MM-DD, so a bad constant shows on the page", () => {
    expect(formatEffectiveDate("soon")).toBe("soon");
    expect(formatEffectiveDate("2026-13-01")).toBe("2026-13-01");
    expect(formatEffectiveDate("2026-09-25.1")).toBe("2026-09-25.1");
  });
});

describe("riderLegalSections", () => {
  it.each(RIDER_LEGAL_DOCS.map((doc) => [doc.slug, doc] as const))(
    "%s gets one contents entry per heading, with ids counted from 1 in order",
    (_slug, doc) => {
      const sections = riderLegalSections(doc);
      const headings = doc.blocks.filter((block) => block.kind === "h2");
      expect(sections).toHaveLength(headings.length);
      sections.forEach((section, index) => {
        expect(section.id).toBe(riderLegalSectionId(index + 1));
        expect(section.id).toBe(`section-${index + 1}`);
      });
      expect(new Set(sections.map((section) => section.id)).size).toBe(sections.length);
    },
  );
});

describe("splitRiderText", () => {
  it("resolves {{legalName}} as its own token between runs of text", () => {
    expect(splitRiderText("between you and {{legalName}}, which operates it")).toEqual([
      { type: "text", value: "between you and " },
      { type: "token", name: "legalName" },
      { type: "text", value: ", which operates it" },
    ]);
  });

  it("still resolves the two client tokens through the shared splitter", () => {
    expect(splitRiderText("write to {{supportEmail}} or {{grievanceEmail}}.")).toEqual([
      { type: "text", value: "write to " },
      { type: "token", name: "supportEmail" },
      { type: "text", value: " or " },
      { type: "token", name: "grievanceEmail" },
      { type: "text", value: "." },
    ]);
  });

  it("finds two legalName tokens in one line, and leaves an unknown token visible", () => {
    expect(splitRiderText("{{legalName}} and {{legalName}} {{oops}}")).toEqual([
      { type: "token", name: "legalName" },
      { type: "text", value: " and " },
      { type: "token", name: "legalName" },
      { type: "text", value: " {{oops}}" },
    ]);
  });

  it("returns nothing for an empty string", () => {
    expect(splitRiderText("")).toEqual([]);
  });
});
