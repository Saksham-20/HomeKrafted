import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/**
 * "Mark as delivered" cannot be rendered in a test here (the client test
 * environment has no DOM), and it is the one delivery action that moves money
 * on a rider's ledger — so the wiring of its cash question is pinned at source,
 * the way `lib/admin-riders/kyc-privacy.spec.ts` pins its screens (R4 round 4).
 *
 * What is guarded, and what it stops:
 *
 * 1. **No screen calls `markDeliveryDelivered` without a cash answer.** The
 *    server answers a 400 for a cash-on-delivery delivery a rider holds when
 *    none is sent, so the pre-round-4 call — `(id, reason)` — is a button that
 *    fails on exactly the deliveries that matter. The answer must come from
 *    `cashAnswerFor`, which is what keeps `false` (no cash) apart from absent
 *    (no question) and refuses to send an answer to a delivery that needs none.
 * 2. **The delivery page opens `OverridePanel` and does not run the override
 *    itself**, so the cash question cannot be bypassed by a second door.
 * 3. **The confirm button waits on `canConfirmOverride`** and the radios are
 *    drawn from `needsCashAnswer`, the pure decisions this file's neighbours
 *    test — so a screen cannot drift into its own copy of the rule.
 * 4. **The panel offers a re-read on a 400 as well as a 409.**
 *
 * Comments are stripped before scanning: the doc comments here and in the
 * screens name the very calls being counted.
 */

const DIR = join(__dirname, "..", "..", "components", "admin", "fleet");

function read(name: string): string {
  return stripComments(readFileSync(join(DIR, name), "utf8"));
}

const SOURCES = readdirSync(DIR).filter((name) => /\.tsx?$/.test(name));

/** Every argument list of a call to `name(` in `source`, read to its matching parenthesis. */
function callsOf(source: string, name: string): string[] {
  const calls: string[] = [];
  let from = 0;
  for (;;) {
    const at = source.indexOf(`${name}(`, from);
    if (at === -1) return calls;
    let depth = 0;
    let end = at + name.length;
    for (; end < source.length; end += 1) {
      const ch = source[end];
      if (ch === "(") depth += 1;
      if (ch === ")") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    calls.push(source.slice(at + name.length + 1, end));
    from = end + 1;
  }
}

describe("the fleet screens are scanned at all", () => {
  it("finds the component files and the panel this file is about", () => {
    expect(SOURCES).toEqual(expect.arrayContaining(["DeliveryDetailClient.tsx", "OverridePanel.tsx", "ReasonPanel.tsx"]));
  });
});

describe("marking a delivery delivered asks the cash question", () => {
  it("never calls markDeliveryDelivered without an answer built by cashAnswerFor", () => {
    const calls = SOURCES.flatMap((name) => callsOf(read(name), "markDeliveryDelivered").map((args) => ({ name, args })));
    // At least the panel's own call: a scan that found nothing would pass this test for the wrong reason.
    expect(calls.length).toBeGreaterThanOrEqual(1);
    for (const { name, args } of calls) {
      expect({ name, usesCashAnswerFor: args.includes("cashAnswerFor(") }).toEqual({ name, usesCashAnswerFor: true });
    }
  });

  it("is run by OverridePanel alone — the delivery page opens the panel and has no second door", () => {
    const page = read("DeliveryDetailClient.tsx");
    expect(page).toContain("<OverridePanel");
    expect(page).not.toContain("markDeliveryDelivered");
    const callers = SOURCES.filter((name) => callsOf(read(name), "markDeliveryDelivered").length > 0);
    expect(callers).toEqual(["OverridePanel.tsx"]);
  });

  it("holds the confirm button on canConfirmOverride and draws the question from needsCashAnswer", () => {
    const panel = read("OverridePanel.tsx");
    expect(panel).toContain("canConfirm={(reason) => canConfirmOverride(");
    expect(panel).toMatch(/const asks = needsCashAnswer\(delivery\)/);
    expect(panel).toContain("asks ?");
    // Nothing is preselected: the choice starts as null and no option carries `defaultChecked`.
    expect(panel).toContain("useState<CashChoice | null>(null)");
    expect(panel).not.toContain("defaultChecked");
  });

  it("offers a re-read for a 400 as well as a 409, and ReasonPanel's own default stays 409 only", () => {
    expect(read("OverridePanel.tsx")).toContain("staleStatuses={OVERRIDE_RELOAD_STATUSES}");
    expect(read("ReasonPanel.tsx")).toContain("staleStatuses = [409]");
  });
});
