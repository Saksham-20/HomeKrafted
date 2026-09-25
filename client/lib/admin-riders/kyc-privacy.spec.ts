import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/**
 * The rider screens handle somebody's Aadhaar photo, PAN, bank account and
 * date of birth. Four things about how they touch it are rules rather than
 * habits, and each is pinned here at source (the client test environment
 * has no DOM, so a rendered test cannot see them):
 *
 * 1. **A KYC photo is fetched only by the `Show photo` button.** Every fetch
 *    is an audit row on the server, so opening a rider's page must not view
 *    a document — which means nothing but a click handler may call `show()`.
 * 2. **The bytes never become a link.** The photo is an object URL in an
 *    `<img>`, revoked on hide and unmount; a document URL in an `href` is a
 *    URL an admin can paste into a chat, which is exactly what streaming it
 *    through the API exists to prevent.
 * 3. **The full bank number is asked for only by the Reveal button**, for
 *    the same audit reason.
 * 4. **A cash adjustment's idempotency key is minted once per operation**
 *    (when the confirm step opens), never per click of Confirm — a
 *    per-click key does nothing for the retry a timeout provokes.
 * 5. **The panel never says an Aadhaar is masked or "never stored in full".**
 *    Only the typed number is kept as four digits; the card photographs are
 *    stored as the rider took them, so the reviewer is told to check the first
 *    8 digits are covered and to reject a card that shows more.
 *
 * Comments are stripped before scanning (`lib/testing/strip-comments.ts`):
 * this file's own doc comments name the very calls it forbids.
 */

const DIR = join(__dirname, "..", "..", "components", "admin", "riders");

function read(name: string): string {
  return stripComments(readFileSync(join(DIR, name), "utf8"));
}

const SOURCES = readdirSync(DIR).filter((name) => /\.tsx?$/.test(name));

/** The body of `function <name>` up to the next top-level `function`/`return (`. Coarse on purpose. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  if (start === -1) return "";
  const rest = source.slice(start + 1);
  const next = rest.search(/\n {2}(?:async )?function \w+\(|\n {2}return \(/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("the rider screens are scanned at all", () => {
  it("finds the component files (guards against the scan matching nothing)", () => {
    expect(SOURCES.length).toBeGreaterThan(10);
    expect(SOURCES).toContain("RiderDocumentRow.tsx");
    expect(SOURCES).toContain("useDocumentImage.ts");
    expect(SOURCES).toContain("RiderBankPanel.tsx");
    expect(SOURCES).toContain("RiderCashPanel.tsx");
  });
});

describe("a KYC photo is fetched only by the Show photo button", () => {
  it("is fetched from exactly one place: the useDocumentImage hook", () => {
    const callers = SOURCES.filter((name) => read(name).includes("fetchRiderDocumentImage"));
    expect(callers).toEqual(["useDocumentImage.ts"]);
  });

  it("has that hook used by exactly one component: the document row", () => {
    const users = SOURCES.filter(
      (name) => name !== "useDocumentImage.ts" && /\buseDocumentImage\s*\(/.test(read(name)),
    );
    expect(users).toEqual(["RiderDocumentRow.tsx"]);
  });

  it("calls show() only from inside an onClick", () => {
    const source = read("RiderDocumentRow.tsx");
    const calls = [...source.matchAll(/image\.show\b/g)];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const before = source.slice(Math.max(0, (call.index ?? 0) - 160), call.index);
      expect(before).toMatch(/onClick/);
    }
  });

  it("never calls show() from an effect in the hook", () => {
    const hook = read("useDocumentImage.ts");
    for (const block of hook.matchAll(/useEffect\(([\s\S]*?)\n {2}\}, \[[^\]]*\]\);/g)) {
      expect(block[1]).not.toMatch(/\bshow\s*\(/);
    }
  });

  it("revokes the object URL on hide and on unmount", () => {
    const hook = read("useDocumentImage.ts");
    expect(hook).toContain("revokeObjectURL");
    // `release` is called from hide(), from a new show(), and from the unmount cleanup.
    expect(hook.match(/release\(\)/g)?.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the bytes never become a link", () => {
  it("puts no document path in an href", () => {
    for (const name of SOURCES) {
      const source = read(name);
      expect(`${name}: ${/href\s*=\s*[{"'`][^>]*documents/.test(source)}`).toBe(`${name}: false`);
    }
  });

  it("draws the photo as an img with an alt, never as a link or an iframe", () => {
    const row = read("RiderDocumentRow.tsx");
    expect(row).toMatch(/<img[^>]*alt=/);
    expect(row).not.toMatch(/<iframe|<embed|<object/);
  });
});

describe("the full bank number is asked for only by the Reveal button", () => {
  it("passes revealBank from one file, inside handleReveal", () => {
    const callers = SOURCES.filter((name) => /revealBank\s*:\s*true/.test(read(name)));
    expect(callers).toEqual(["RiderBankPanel.tsx"]);
    expect(functionBody(read("RiderBankPanel.tsx"), "handleReveal")).toMatch(/revealBank\s*:\s*true/);
  });
});

describe("a cash adjustment's key is minted once per operation", () => {
  const cash = read("RiderCashPanel.tsx");

  it("mints it when the confirm step opens, and not when Confirm is pressed", () => {
    expect(functionBody(cash, "handleReview")).toMatch(/mintKey\(/);
    expect(functionBody(cash, "handleConfirm")).not.toMatch(/mintKey\(/);
    expect(cash.match(/mintKey\(/g)?.length).toBe(2); // the definition and the one call
  });

  it("keeps the key across a failed attempt and discards it on cancel and on success", () => {
    const confirm = functionBody(cash, "handleConfirm");
    // The catch must not clear it — a retry after a timeout is the same operation.
    const catchBlock = confirm.slice(confirm.indexOf("catch"));
    expect(catchBlock).not.toMatch(/operationKey\.current\s*=\s*null/);
    expect(confirm).toMatch(/operationKey\.current\s*=\s*null/);
    expect(functionBody(cash, "handleBack")).toMatch(/operationKey\.current\s*=\s*null/);
  });
});

describe("the portal's no-native-dialog rule", () => {
  it("uses no window.confirm, window.prompt or alert in the rider screens", () => {
    for (const name of SOURCES) {
      const source = read(name);
      // A local function that happens to be called `confirm` is not the dialog,
      // so a declaration (`function confirm(`) does not count; a call does.
      const dialog = /\bwindow\.(?:confirm|prompt|alert)\s*\(|(?<![.\w$])(?<!function\s)(?:confirm|prompt|alert)\s*\(/;
      expect(`${name}: ${dialog.test(source)}`).toBe(`${name}: false`);
    }
  });
});

describe("the panel does not claim an Aadhaar photograph is masked", () => {
  it("has the application section read the storage note, not a hand-written claim", () => {
    const detail = read("RiderDetailClient.tsx");
    expect(detail).toMatch(/AADHAAR_STORAGE_NOTE/);
    expect(detail).not.toMatch(/never stored in full/i);
    expect(detail).not.toMatch(/only the last four digits exist/i);
  });

  it("has the document row show the reviewer's check on a pending Aadhaar photo", () => {
    const row = read("RiderDocumentRow.tsx");
    expect(row).toMatch(/documentReviewHint\(row\.kind\)/);
    expect(row).toMatch(/doc\.status === "pending"/);
  });
});
