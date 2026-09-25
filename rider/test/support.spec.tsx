/**
 * Support tickets (docs/RIDER-APP.md R4): the seven categories and how a
 * screen reaches one; the new-ticket form; the list and the thread.
 *
 * Expected subjects and sentences are written out by hand.
 */
import React, { act } from "react";

import { ApiError } from "@/api/http";
import { addTicketMessage, createTicket, getTicket, listTickets } from "@/api/support";
import type { SupportCategory } from "@/api/types";
import { translate } from "@/i18n";
import {
  CATEGORY_LABEL_KEY,
  SUBJECT_MAX,
  SUPPORT_CATEGORIES,
  SUPPORT_ENTRY_CATEGORY,
  categoryText,
  deriveSubject,
  isSupportCategory,
  newTicketHref,
  parseSupportCategory,
  ticketStatusText,
} from "@/support/categories";
import NewTicketScreen from "../app/(app)/account/tickets/new";
import TicketsScreen from "../app/(app)/account/tickets/index";
import TicketThreadScreen from "../app/(app)/account/tickets/[id]";
import { makeTicket } from "./fixtures";
import { allText, findControl, isDisabled, press, renderScreen, requireControl, typeInto } from "./render";

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string | string[] | undefined> = {};
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args), replace: (...args: unknown[]) => mockReplace(...args) },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/api/support", () => ({
  listTickets: jest.fn(),
  getTicket: jest.fn(),
  createTicket: jest.fn(),
  addTicketMessage: jest.fn(),
}));

const listMock = listTickets as jest.Mock;
const getMock = getTicket as jest.Mock;
const createMock = createTicket as jest.Mock;
const replyMock = addTicketMessage as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe("categories", () => {
  test("the seven categories are exactly the server's, by value and in the order a rider sees them", () => {
    expect([...SUPPORT_CATEGORIES]).toEqual([
      "payout",
      "cash_deposit",
      "order_problem",
      "app_problem",
      "safety_accident",
      "account_documents",
      "other",
    ]);
  });

  test("every category has a plain label in English and Hindi, the two languages every string is held to (Punjabi has none of these yet and shows the English) — a rider never sees a raw code", () => {
    for (const category of SUPPORT_CATEGORIES) {
      const key = CATEGORY_LABEL_KEY[category];
      expect(translate(key, "en")).toMatch(/^[A-Z]/);
      expect(translate(key, "en")).not.toContain("_");
      expect(translate(key, "hi")).not.toBe(translate(key, "en"));
    }
    expect(translate(CATEGORY_LABEL_KEY.cash_deposit, "en")).toBe("Cash or a deposit");
    expect(translate(CATEGORY_LABEL_KEY.safety_accident, "en")).toBe("Safety or an accident");
  });

  test("a route param preselects a category only when it IS one — an unknown value means nothing chosen", () => {
    expect(parseSupportCategory("cash_deposit")).toBe("cash_deposit");
    expect(parseSupportCategory(["payout", "other"])).toBe("payout");
    expect(parseSupportCategory("Cash")).toBeUndefined();
    expect(parseSupportCategory("")).toBeUndefined();
    expect(parseSupportCategory(undefined)).toBeUndefined();
    expect(isSupportCategory(null)).toBe(false);
  });

  test("Cash opens cash_deposit, Earnings opens payout, an SOS follow-up opens safety_accident", () => {
    expect(SUPPORT_ENTRY_CATEGORY.cash).toBe("cash_deposit");
    expect(SUPPORT_ENTRY_CATEGORY.earnings).toBe("payout");
    expect(SUPPORT_ENTRY_CATEGORY.sos).toBe("safety_accident");
    expect(newTicketHref("earnings")).toEqual({ pathname: "/account/tickets/new", params: { category: "payout" } });
    expect(newTicketHref()).toEqual({ pathname: "/account/tickets/new", params: {} });
  });

  test("the subject the queue shows is the English category and the first line of what the rider wrote", () => {
    expect(deriveSubject("cash_deposit", "  I paid ₹500 at 4pm\nand it still shows as owed ")).toBe(
      "Cash or a deposit: I paid ₹500 at 4pm",
    );
    expect(deriveSubject("other", "")).toBe("Something else");
  });

  test("a long first line is cut to the server's 200-character subject limit, with an ellipsis", () => {
    const subject = deriveSubject("payout", "x".repeat(500));
    expect(subject).toHaveLength(SUBJECT_MAX);
    expect(subject.startsWith("Payout or earnings: xxx")).toBe(true);
    expect(subject.endsWith("…")).toBe(true);
  });

  test("an unknown status or category from the server is shown as written, not a crash", () => {
    const t = (key: Parameters<typeof translate>[0]) => translate(key, "en");
    expect(ticketStatusText("in-progress", t)).toBe("In progress");
    expect(ticketStatusText("waiting-on-legal", t)).toBe("waiting-on-legal");
    expect(categoryText("payout", t)).toBe("Payout or earnings");
    expect(categoryText(null, t)).toBeNull();
    expect(categoryText("something_new", t)).toBeNull();
  });
});

describe("new ticket", () => {
  const OPTIONS: Record<SupportCategory, string> = {
    payout: "Payout or earnings",
    cash_deposit: "Cash or a deposit",
    order_problem: "A problem with an order",
    app_problem: "The app isn't working",
    safety_accident: "Safety or an accident",
    account_documents: "My account or documents",
    other: "Something else",
  };

  function selected(tree: Parameters<typeof findControl>[0]): string[] {
    return (Object.entries(OPTIONS) as [SupportCategory, string][])
      .filter(([, label]) => requireControl(tree, label).props.accessibilityState?.selected === true)
      .map(([category]) => category);
  }

  test("opened from Cash (?category=cash_deposit) it arrives with that one chosen, and all seven are offered", async () => {
    mockParams = { category: "cash_deposit" };
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));
    for (const label of Object.values(OPTIONS)) expect(findControl(tree, label)).toBeDefined();
    expect(selected(tree)).toEqual(["cash_deposit"]);
  });

  test("opened with no category, or an unknown one, nothing is chosen and Send stays disabled even with a message", async () => {
    mockParams = { category: "cash" };
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));
    expect(selected(tree)).toEqual([]);
    await typeInto(tree, "What happened?", "my deposit is missing");
    expect(isDisabled(requireControl(tree, "Send to support"))).toBe(true);
    await press(tree, "Something else");
    expect(isDisabled(requireControl(tree, "Send to support"))).toBe(false);
  });

  test("beside 'Safety or an accident' the screen says a ticket is not an alert and points at SOS and 112 — no other option carries that warning", async () => {
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));

    const safety = requireControl(tree, "Safety or an accident");
    expect(safety.props.accessibilityHint).toContain("it is not an alert");
    expect(safety.props.accessibilityHint).toContain("SOS button");
    expect(safety.props.accessibilityHint).toContain("call 112");
    for (const other of ["Payout or earnings", "Cash or a deposit", "A problem with an order", "The app isn't working", "My account or documents", "Something else"]) {
      expect(requireControl(tree, other).props.accessibilityHint).toBeUndefined();
    }
  });

  test("a category with no message cannot be sent", async () => {
    mockParams = { category: "payout" };
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));
    expect(isDisabled(requireControl(tree, "Send to support"))).toBe(true);
    await typeInto(tree, "What happened?", "   ");
    expect(isDisabled(requireControl(tree, "Send to support"))).toBe(true);
  });

  test("sending posts subject, chat channel, category and the trimmed message, then opens the new thread", async () => {
    mockParams = { category: "cash_deposit" };
    createMock.mockResolvedValue(makeTicket({ id: "t9" }));
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));
    await typeInto(tree, "What happened?", "  my deposit is missing\nUTR 123456789012  ");
    await press(tree, "Send to support");

    expect(createMock).toHaveBeenCalledWith({
      subject: "Cash or a deposit: my deposit is missing",
      channel: "chat",
      category: "cash_deposit",
      message: "my deposit is missing\nUTR 123456789012",
    });
    expect(mockReplace).toHaveBeenCalledWith("/account/tickets/t9");
  });

  test("a refusal is shown verbatim, nothing navigates, and the rider's message is still in the box", async () => {
    mockParams = { category: "payout" };
    createMock.mockRejectedValue(new ApiError(400, "BAD_REQUEST", "message must be shorter than or equal to 4000 characters"));
    const { tree } = await renderScreen(React.createElement(NewTicketScreen));
    await typeInto(tree, "What happened?", "a long story");
    await press(tree, "Send to support");

    expect(allText(tree)).toContain("message must be shorter than or equal to 4000 characters");
    expect(mockReplace).not.toHaveBeenCalled();
    const field = tree.root.findAll((n) => n.props?.accessibilityLabel === "What happened?" && typeof n.props.onChangeText === "function")[0];
    expect(field.props.value).toBe("a long story");
  });
});

describe("ticket list", () => {
  test("an empty list says so, naming who has nothing from the rider", async () => {
    listMock.mockResolvedValue([]);
    const { tree } = await renderScreen(React.createElement(TicketsScreen));
    expect(allText(tree)).toContain("You haven't raised anything with Homekrafted support yet.");
  });

  test("a failed read is a Try again notice — never the empty sentence — and Try again asks again", async () => {
    listMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
    listMock.mockResolvedValueOnce([makeTicket()]);
    const { tree } = await renderScreen(React.createElement(TicketsScreen));

    expect(allText(tree)).toContain("We couldn't load your tickets.");
    expect(allText(tree)).not.toContain("You haven't raised anything");

    await press(tree, "Try again");
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(allText(tree)).toContain("Cash or a deposit: my deposit is missing");
    expect(allText(tree)).not.toContain("We couldn't load your tickets.");
  });

  test("a row shows the status in plain words and the category, and opens that ticket's thread", async () => {
    listMock.mockResolvedValue([makeTicket({ status: "in-progress" })]);
    const { tree } = await renderScreen(React.createElement(TicketsScreen));

    expect(allText(tree)).toContain("In progress");
    expect(allText(tree)).toContain("Cash or a deposit");
    await press(tree, "Cash or a deposit: my deposit is missing");
    expect(mockPush).toHaveBeenCalledWith("/account/tickets/t1");
  });

  test("Raise a ticket opens the form with no category preselected", async () => {
    listMock.mockResolvedValue([]);
    const { tree } = await renderScreen(React.createElement(TicketsScreen));
    await press(tree, "Raise a ticket");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/account/tickets/new", params: {} });
  });
});

describe("ticket thread", () => {
  beforeEach(() => {
    mockParams = { id: "t1" };
  });

  const withAgentReply = () =>
    makeTicket({
      messages: [
        { id: "m1", ticketId: "t1", sender: "user", body: "my deposit is missing", createdAt: "2026-09-25T09:00:00.000Z" },
        { id: "m2", ticketId: "t1", sender: "agent", body: "We're checking the UTR.", createdAt: "2026-09-25T10:00:00.000Z" },
      ],
    });

  test("shows both sides of the conversation with who said what", async () => {
    getMock.mockResolvedValue(withAgentReply());
    const { tree } = await renderScreen(React.createElement(TicketThreadScreen));

    expect(getMock).toHaveBeenCalledWith("t1");
    expect(allText(tree)).toContain("my deposit is missing");
    expect(allText(tree)).toContain("We're checking the UTR.");
    expect(allText(tree)).toContain("You");
    expect(allText(tree)).toContain("Homekrafted support");
  });

  test("a failed read is a Try again notice, not an empty thread", async () => {
    getMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
    getMock.mockResolvedValueOnce(withAgentReply());
    const { tree } = await renderScreen(React.createElement(TicketThreadScreen));
    expect(allText(tree)).toContain("We couldn't load this ticket.");

    await press(tree, "Try again");
    expect(allText(tree)).toContain("We're checking the UTR.");
  });

  test("while a reply is sending the box and button are disabled and a sentence says why; afterwards the draft clears", async () => {
    getMock.mockResolvedValue(withAgentReply());
    let finish!: (ticket: ReturnType<typeof makeTicket>) => void;
    replyMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { tree } = await renderScreen(React.createElement(TicketThreadScreen));

    await typeInto(tree, "Your reply", "UTR is 123456789012");
    // Do not await `press`: the send is still in flight when we look.
    const pending = press(tree, "Send reply");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(allText(tree)).toContain("Sending your message…");
    const field = tree.root.findAll((n) => n.props?.accessibilityLabel === "Your reply" && typeof n.props.onChangeText === "function")[0];
    expect(field.props.editable).toBe(false);
    expect(isDisabled(requireControl(tree, "Send reply"))).toBe(true);
    expect(replyMock).toHaveBeenCalledWith("t1", "UTR is 123456789012");

    const updated = withAgentReply();
    updated.messages.push({ id: "m3", ticketId: "t1", sender: "user", body: "UTR is 123456789012", createdAt: "2026-09-25T11:00:00.000Z" });
    await act(async () => {
      finish(updated);
      await pending;
    });

    expect(allText(tree)).not.toContain("Sending your message…");
    expect(allText(tree)).toContain("UTR is 123456789012");
    const after = tree.root.findAll((n) => n.props?.accessibilityLabel === "Your reply" && typeof n.props.onChangeText === "function")[0];
    expect(after.props.value).toBe("");
  });

  test("a reply that fails shows the server's sentence and KEEPS the draft", async () => {
    getMock.mockResolvedValue(withAgentReply());
    replyMock.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Support ticket not found"));
    const { tree } = await renderScreen(React.createElement(TicketThreadScreen));
    await typeInto(tree, "Your reply", "still waiting");
    await press(tree, "Send reply");

    expect(allText(tree)).toContain("Support ticket not found");
    const field = tree.root.findAll((n) => n.props?.accessibilityLabel === "Your reply" && typeof n.props.onChangeText === "function")[0];
    expect(field.props.value).toBe("still waiting");
  });

  test("a resolved ticket says a reply will reopen it", async () => {
    getMock.mockResolvedValue({ ...withAgentReply(), status: "resolved" });
    const { tree } = await renderScreen(React.createElement(TicketThreadScreen));
    expect(allText(tree)).toContain("marked resolved");
  });
});
