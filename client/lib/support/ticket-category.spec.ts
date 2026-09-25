import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "@/lib/testing/strip-comments";
import {
  RIDER_TICKET_CATEGORY_LABEL,
  isRiderTicket,
  ticketCategoryLabel,
  ticketCategoryTone,
} from "./ticket-category";

/*
  The rider app's help screen files a ticket with a category, the server stores
  it (`SupportTicket.category`, rider tickets only) and returns it on every read
  — and the admin desk never showed it, so a "Safety or an accident" ticket sat
  in the shopper queue looking like any other. These pin what the desk now says
  about it.
*/

const CLIENT_ROOT = join(__dirname, "..", "..");
const read = (relative: string) => stripComments(readFileSync(join(CLIENT_ROOT, relative), "utf8"));

describe("the categories a rider can file under", () => {
  it("are exactly the ones the server accepts — a category the desk cannot name would arrive as a raw enum", () => {
    const dto = stripComments(
      readFileSync(
        join(CLIENT_ROOT, "..", "server", "src", "support", "dto", "create-support-ticket.dto.ts"),
        "utf8",
      ),
    );
    const list = /RIDER_SUPPORT_CATEGORIES\s*=\s*\[([^\]]*)\]/.exec(dto)?.[1] ?? "";
    const server = [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(server).toHaveLength(7);
    expect(Object.keys(RIDER_TICKET_CATEGORY_LABEL).sort()).toEqual([...server].sort());
  });

  it("are named in the desk's words, never with an underscore", () => {
    expect(ticketCategoryLabel("payout")).toBe("Payout");
    expect(ticketCategoryLabel("cash_deposit")).toBe("Cash or deposit");
    expect(ticketCategoryLabel("order_problem")).toBe("Order problem");
    expect(ticketCategoryLabel("app_problem")).toBe("App problem");
    expect(ticketCategoryLabel("safety_accident")).toBe("Safety or accident");
    expect(ticketCategoryLabel("account_documents")).toBe("Account or documents");
    expect(ticketCategoryLabel("other")).toBe("Other");
    for (const label of Object.values(RIDER_TICKET_CATEGORY_LABEL)) expect(label).not.toContain("_");
  });

  it("still names one the desk has not heard of, rather than dropping the tag that says a rider wrote it", () => {
    expect(ticketCategoryLabel("vehicle_breakdown")).toBe("Vehicle breakdown");
  });

  it("does not mistake an object property for a category", () => {
    expect(ticketCategoryLabel("constructor")).toBe("Constructor");
    expect(ticketCategoryLabel("toString")).toBe("ToString");
  });

  it("says nothing for a ticket with no category — every shopper ticket, and a rider's who skipped it", () => {
    expect(ticketCategoryLabel(undefined)).toBeUndefined();
    expect(ticketCategoryLabel(null)).toBeUndefined();
    expect(ticketCategoryLabel("")).toBeUndefined();
    expect(ticketCategoryLabel("   ")).toBeUndefined();
  });
});

describe("telling a rider's ticket from a shopper's", () => {
  it("is a rider's when it carries a category — the server writes one for nobody else", () => {
    expect(isRiderTicket({ category: "payout" })).toBe(true);
    expect(isRiderTicket({ category: "safety_accident" })).toBe(true);
  });

  it("is not, without one", () => {
    expect(isRiderTicket({})).toBe(false);
    expect(isRiderTicket({ category: null })).toBe(false);
    expect(isRiderTicket({ category: "" })).toBe(false);
  });
});

describe("what stands out on the desk", () => {
  it("marks a safety or accident ticket as the one to read first, and no other", () => {
    expect(ticketCategoryTone("safety_accident")).toBe("danger");
    for (const other of ["payout", "cash_deposit", "order_problem", "app_problem", "account_documents", "other"]) {
      expect(ticketCategoryTone(other)).toBe("neutral");
    }
    expect(ticketCategoryTone(undefined)).toBe("neutral");
  });
});

describe("the support queue shows it", () => {
  it("draws the category tags on both the queue row and the open ticket", () => {
    const queue = read("components/admin/SupportQueueClient.tsx");
    expect(queue).toMatch(/import\s*\{\s*TicketCategoryTags\s*\}/);
    expect(queue.match(/<TicketCategoryTags\b/g)).toHaveLength(2);
    expect(queue).toMatch(/<TicketCategoryTags category=\{ticket\.category\}/);
    expect(queue).toMatch(/<TicketCategoryTags category=\{selected\.category\}/);
  });

  it("has the tags read the helper, and a ticket type that carries the field", () => {
    expect(read("components/admin/TicketCategoryTags.tsx")).toMatch(/ticketCategoryLabel\(/);
    // Scoped to the interface: `shared.ts` holds a good many optional fields.
    const ticket = /export interface SupportTicket \{[\s\S]*?\n\}/.exec(read("lib/types/shared.ts"))?.[0] ?? "";
    expect(ticket).toMatch(/category\?:\s*string\s*\|\s*null/);
  });
});
