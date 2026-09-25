import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { stripComments } from "@/lib/testing/strip-comments";
import { POLICY_DOCS, FOOTER_COLUMNS, SITEMAP_GROUPS, type PolicyBlock } from "@/lib/policies";
import {
  RIDER_AGREEMENT,
  RIDER_AGREEMENT_VERSION,
  RIDER_HOME_PATH,
  RIDER_LEGAL_DOCS,
  RIDER_LEGAL_EFFECTIVE_DATE,
  RIDER_PRIVACY,
  RIDER_PRIVACY_VERSION,
  RIDER_PUBLIC_PATHS,
  RIDER_SITEMAP_GROUP,
  RIDE_WITH_US,
  formatEffectiveDate,
  riderLegalSectionId,
  riderLegalSections,
  type RiderLegalDoc,
} from "./index";
import { splitRiderText } from "./tokens";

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

const allText = (doc: RiderLegalDoc): string[] => [doc.title, doc.lead, doc.description, ...textOf(doc.blocks)];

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
    expect(privacy).toMatch(/Delivery proof photos, and the location recorded with them: for as long as we need them/);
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
    proofs: [/when and where each pickup and drop-off photo was taken/],
    location: [/the last position the app saw/, /a summary of your location trail: how many points we hold, and from when to when/],
    cashEntries: [/your cash entries/],
    deposits: [/\bdeposits\b/],
    payouts: [/\bpayouts\b/],
    sosEvents: [/your SOS alerts with the position the app had when you sent each one/],
    supportTickets: [/your support tickets/],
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

  it("neither document is one of the client's sixteen, the footer's links or the client sitemap groups", () => {
    expect(POLICY_DOCS).toHaveLength(16);
    const hrefs = [...FOOTER_COLUMNS, ...SITEMAP_GROUPS].flatMap((column) => column.links.map((link) => link.href));
    for (const path of RIDER_PUBLIC_PATHS) {
      expect(POLICY_DOCS.some((doc) => doc.path === path)).toBe(false);
      expect(hrefs).not.toContain(path);
    }
  });

  it("lib/rider-legal imports nothing from lib/policies but its types, builders and token splitter", () => {
    for (const file of ["types.ts", "tokens.ts", "agreement.ts", "privacy.ts", "recruitment.ts", "index.ts", "versions.ts"]) {
      const source = stripComments(read(`lib/rider-legal/${file}`));
      for (const match of source.matchAll(/from\s*["']@\/lib\/policies(?:\/([^"']+))?["']/g)) {
        expect({ file, from: match[1] }).toEqual({ file, from: expect.stringMatching(/^(types|tokens)$/) });
      }
    }
  });
});

describe("public reachability", () => {
  it("robots.txt disallows none of the three rider routes", () => {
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

  it("the crawler sitemap lists all three routes as absolute URLs", async () => {
    // Mock mode keeps the catalogue reads off the network; the three rider
    // entries are static, so they are present either way — but a failing
    // fetch inside the try would otherwise slow this spec for no reason.
    const previous = process.env.NEXT_PUBLIC_USE_MOCK;
    process.env.NEXT_PUBLIC_USE_MOCK = "true";
    try {
      const urls = (await sitemap()).map((entry) => entry.url);
      for (const path of RIDER_PUBLIC_PATHS) {
        expect(urls.filter((url) => url.endsWith(path) && /^https?:\/\//.test(url))).toHaveLength(1);
      }
      expect(RIDER_PUBLIC_PATHS).toEqual(["/rider", "/rider/terms", "/rider/privacy"]);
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
