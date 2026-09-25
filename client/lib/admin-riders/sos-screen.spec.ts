import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";

/*
  A structural spec, in the repo's sense (see CLAUDE.md, "Tests"): it scans
  the screen's source, because jest here runs in `node` with no component
  rendering. It exists because `/admin/sos` shipped without paging — the
  server sends 25 an alert-page and a `total`, and the screen never sent
  `page` and rendered no `Pager` — so with more than 25 alerts the rest were
  unreachable, and Acknowledged, Resolved and All could show only the newest
  25 for ever. The segment counts came from the server's summary and said the
  true number, which made the missing rows look like a fault rather than a
  gap. Comments are stripped first: a scan that counts a comment as code
  fails open.
*/

const CLIENT_ROOT = join(__dirname, "..", "..");
const SCREEN = stripComments(readFileSync(join(CLIENT_ROOT, "components/admin/riders/SosAlertsClient.tsx"), "utf8"));

/** The text of `function name(...) { ... }` up to its closing brace at the same indent (two spaces, inside the component). */
function functionBody(name: string): string {
  const match = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(SCREEN);
  return match ? match[1] : "";
}

describe("the SOS screen is paged — the server sends 25 at a time and says how many there are", () => {
  it("renders the portal Pager", () => {
    expect(SCREEN).toMatch(/import \{ Pager \} from "@\/components\/portal\/Pager";/);
    expect(SCREEN).toMatch(/<Pager\b/);
  });

  it("gives the Pager the page count worked out from the server's own total and page size", () => {
    expect(SCREEN).toMatch(/lastPage=\{lastPage\(data\.total, data\.pageSize\)\}/);
  });

  it("asks the server for the page it is showing on every read", () => {
    const call = /listAdminSos\(\{([^}]*)\}\)/.exec(SCREEN);
    expect(call).not.toBeNull();
    expect(call?.[1]).toMatch(/\bpage\b/);
  });

  it("reads again whenever the page changes", () => {
    const readEffect = [...SCREEN.matchAll(/\}, \[([^\]]*)\]\);/g)].map((m) => m[1]).find((deps) => deps.includes("reloadToken"));
    expect(readEffect).toBeDefined();
    expect(readEffect).toMatch(/\bpage\b/);
  });

  it("goes back to page 1 when the filter changes — page 4 of Open means nothing in Resolved", () => {
    expect(functionBody("changeFilter")).toMatch(/setPage\(1\)/);
  });

  it("drops the page being left when the operator turns the page, and puts focus on the heading", () => {
    const body = functionBody("changePage");
    expect(body).toMatch(/setPage\(next\)/);
    expect(body).toMatch(/setData\(null\)/);
    expect(body).toMatch(/setResolvingId\(null\)/);
    expect(body).toMatch(/setFocusTick/);
  });

  it("does not turn the page while an action is in flight", () => {
    expect(SCREEN).toMatch(/<Pager[\s\S]*?disabled=\{busyId !== null\}/);
  });

  it("falls back to the last real page instead of showing an empty queue, and compares arrivals on page 1 only", () => {
    expect(SCREEN).toMatch(/sosPageToShow\(page, read\.total, read\.pageSize\)/);
    expect(SCREEN).toMatch(/tracksArrivals\(filter, page\)/);
  });
});
