/**
 * "Your data" (docs/RIDER-APP.md R4): a copy through the OS share sheet,
 * and a deletion REQUEST — a two-step, never an act.
 *
 * Expected sentences are written out by hand.
 */
import React from "react";
import { Share } from "react-native";

import { ApiError } from "@/api/http";
import { cancelDeletion, getMyExport, requestDeletion } from "@/api/dataRights";
import { getMe } from "@/api/rider";
import type { RiderDataExport } from "@/api/types";
import { exportToText, shareExport } from "@/account/shareExport";
import { translate } from "@/i18n";
import { stopBackgroundLocation } from "@/location/service";
import YourDataScreen from "../app/(app)/account/data";
import { makeRiderMe } from "./fixtures";
import { allText, findControl, press, renderScreen, requireControl, typeInto } from "./render";

jest.mock("@/api/rider", () => ({ getMe: jest.fn() }));
jest.mock("@/api/dataRights", () => ({
  ...jest.requireActual("@/api/dataRights"),
  getMyExport: jest.fn(),
  requestDeletion: jest.fn(),
  cancelDeletion: jest.fn(),
}));
jest.mock("@/location/service", () => ({ stopBackgroundLocation: jest.fn(async () => undefined) }));

const getMeMock = getMe as jest.Mock;
const exportMock = getMyExport as jest.Mock;
const requestMock = requestDeletion as jest.Mock;
const cancelMock = cancelDeletion as jest.Mock;
const stopMock = stopBackgroundLocation as jest.Mock;

const EXPORT: RiderDataExport = {
  generatedAt: "2026-09-25T09:00:00.000Z",
  profile: { fullName: "Ravi Kumar", aadhaarLast4: "1234" },
  jobs: [{ id: "j1", orderRef: "HK2042", status: "delivered" }],
};

let share: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  getMeMock.mockResolvedValue(makeRiderMe());
  share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
});

afterEach(() => {
  share.mockRestore();
});

describe("a copy of my data", () => {
  // What the paragraph above the button promises has to be what `GET
  // /rider/me/export` carries (server/src/rider/rider-export.mapper.ts): profile,
  // consents, documents (status only), jobs (AREA labels only), proofs (WHEN each
  // photo was taken — the server records no place with one — never the photo),
  // location (the last position and a SUMMARY of the trail), cashEntries, deposits,
  // payouts, sosEvents (with positions), supportTickets, devices (the phones
  // registered for notifications: app version, when last seen — never the token) —
  // and `notIncluded`: the full trail and the KYC photographs (ask support), other
  // people's details, the pickup/drop-off photos and the notification tokens.
  //
  // CHANGED 2026-09-26: this used to expect "when and where each pickup and delivery
  // photo was taken". That was the behaviour being corrected — `RiderJobsService`
  // creates a `DeliveryProof` with no lat/lng, so "where" was never true, and the
  // web privacy policy (§7) stopped saying it. It also did not mention the devices
  // section or the withheld tokens, both of which the export has.
  test("says what the copy holds — each thing the export carries — and what it leaves out", async () => {
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    const text = allText(tree);

    expect(text).toContain("your profile, consents and document statuses");
    expect(text).toContain("your deliveries (areas only), cash entries, deposits and payouts");
    expect(text).toContain("your SOS alerts with the positions they were sent from");
    expect(text).toContain("your support tickets");
    expect(text).toContain("the last position the app saw");
    expect(text).toContain("a summary of your location trail");
    expect(text).toContain("the phones registered for notifications, with the app version each runs and when it was last seen");
    expect(text).toContain("when each pickup and drop-off photo was taken");

    expect(text).toContain("The full location trail and your KYC photographs aren't in the copy — you can ask support for them.");
    expect(text).toContain("customers' names, phone numbers and addresses");
    expect(text).toContain("the pickup and drop-off photos themselves");
    expect(text).toContain("the notification tokens for your phones, which work like a password");
  });

  // The server records no position with a delivery photo, so the app must not say it does — in any
  // of the three languages (the English phrase is the removed one; the Hindi and Punjabi words for
  // "where" are the same claim in the rider's own language).
  test("no longer says WHERE a delivery photo was taken — the server records no place with one", async () => {
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    const text = allText(tree);

    expect(text).not.toContain("and where each");
    expect(text).not.toMatch(/where each (pickup|drop-off|delivery)/i);
    expect(translate("data.copyBody", "hi")).not.toContain("कब और कहाँ");
    expect(translate("data.copyBody", "pa")).not.toContain("ਕਦੋਂ ਤੇ ਕਿੱਥੇ");
  });

  test.each(["hi", "pa"] as const)("%s: also names the registered phones and says the tokens are left out", (language) => {
    const body = translate("data.copyBody", language);

    // "…which work like a password" — the notification tokens are withheld for the same reason the policy gives.
    expect(body).toContain(language === "hi" ? "पासवर्ड" : "ਪਾਸਵਰਡ");
    // "…the phones registered for notifications…"
    expect(body).toContain(language === "hi" ? "रजिस्टर" : "ਰਜਿਸਟਰ");
  });

  test("no longer says the copy is only profile, deliveries, cash, payouts, SOS alerts and tickets — that list left out where the rider was, and the export says so", async () => {
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    expect(allText(tree)).not.toContain("your profile, deliveries, cash, payouts, SOS alerts and support tickets");
  });

  test.each(["hi", "pa"] as const)("%s: the paragraph is in the rider's own language, and still names SOS alerts and KYC photographs", (language) => {
    const body = translate("data.copyBody", language);

    expect(body).not.toBe(translate("data.copyBody", "en"));
    expect(body).toContain("SOS");
    expect(body).toContain("KYC");
  });

  test("fetches the export and hands the whole thing, pretty-printed, to the share sheet", async () => {
    exportMock.mockResolvedValue(EXPORT);
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");

    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(1);
    const content = share.mock.calls[0][0] as { title: string; message: string };
    expect(content.title).toBe("My Homekrafted Rider data");
    expect(content.message).toBe(JSON.stringify(EXPORT, null, 2));
    expect(JSON.parse(content.message)).toEqual(EXPORT);
    expect(allText(tree)).toContain("Your copy is ready");
  });

  test("closing the share sheet without saving is said plainly, not reported as a success", async () => {
    exportMock.mockResolvedValue(EXPORT);
    share.mockResolvedValue({ action: Share.dismissedAction });
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");

    expect(allText(tree)).toContain("Nothing was saved");
    expect(allText(tree)).not.toContain("Your copy is ready");
  });

  test("the throttle (429) is a sentence about asking too often, and nothing is shared", async () => {
    exportMock.mockRejectedValue(new ApiError(429, "RATE_LIMITED", "Too many requests just now — wait a moment and try again."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");

    expect(allText(tree)).toContain("You can only ask for a copy of your data a few times an hour");
    expect(share).not.toHaveBeenCalled();
  });

  test("any other refusal is the server's own sentence, and an unreachable server is said as such", async () => {
    exportMock.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "You can't export this account."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    await press(tree, "Get a copy of my data");
    expect(allText(tree)).toContain("You can't export this account.");

    exportMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "You appear to be offline."));
    await press(tree, "Get a copy of my data");
    expect(allText(tree)).toContain("You appear to be offline.");
  });

  test("a phone that cannot open the share sheet is told so, with the data already fetched", async () => {
    exportMock.mockResolvedValue(EXPORT);
    share.mockRejectedValue(new Error("no share target"));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");

    expect(allText(tree)).toContain("your phone couldn't open the share sheet");
  });

  test("a share sheet that failed does not spend another of the three-an-hour export requests on Try again — the copy already fetched is shared again", async () => {
    exportMock.mockResolvedValue(EXPORT);
    share.mockRejectedValueOnce(new Error("Failed to launch chooser"));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");
    expect(allText(tree)).toContain("your phone couldn't open the share sheet");
    expect(exportMock).toHaveBeenCalledTimes(1);

    await press(tree, "Get a copy of my data");

    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(2);
    expect((share.mock.calls[1][0] as { message: string }).message).toBe(JSON.stringify(EXPORT, null, 2));
    expect(allText(tree)).toContain("Your copy is ready");
    expect(allText(tree)).not.toContain("your phone couldn't open the share sheet");
  });

  test("once a copy has been shared, the next request fetches a fresh one — the kept copy is for a failed sheet only", async () => {
    exportMock.mockResolvedValue(EXPORT);
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");
    await press(tree, "Get a copy of my data");

    expect(exportMock).toHaveBeenCalledTimes(2);
    expect(share).toHaveBeenCalledTimes(2);
  });

  test("a failed sheet says the copy may be too large for it — Try again alone is not the whole answer", async () => {
    exportMock.mockResolvedValue(EXPORT);
    share.mockRejectedValue(new Error("Failed to launch chooser"));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Get a copy of my data");

    expect(allText(tree)).toContain("your copy may be too large for it");
    expect(allText(tree)).toContain("raise a ticket");
  });

  test("shareExport: 'dismissed' only when the sheet reports dismissal, and the message is the pretty-printed JSON", async () => {
    const shareFn = jest.fn(async () => ({ action: Share.dismissedAction }));
    await expect(shareExport(EXPORT, "t", shareFn)).resolves.toBe("dismissed");
    expect(shareFn).toHaveBeenCalledWith({ title: "t", message: exportToText(EXPORT) });
    await expect(shareExport(EXPORT, "t", async () => ({ action: Share.sharedAction }))).resolves.toBe("shared");
  });
});

describe("delete my account", () => {
  test("says in plain words what a request does — offline now, an admin completes it, some records are retained — and states no retention period", async () => {
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    const text = allText(tree);

    expect(text).toContain("you'll go offline straight away");
    expect(text).toContain("An admin then completes the request");
    expect(text).toContain("Some records we are required to keep will be retained");
    // How long is a legal decision nobody has made; the app must not invent a number.
    expect(text).not.toMatch(/\b\d+\s*(day|week|month|year)s?\b/i);
  });

  test("the first press only asks 'are you sure' — nothing is sent, and Keep my account backs out cleanly", async () => {
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Delete my account");
    expect(allText(tree)).toContain("Ask us to delete your account?");
    expect(requestMock).not.toHaveBeenCalled();

    await press(tree, "Keep my account");
    expect(requestMock).not.toHaveBeenCalled();
    expect(allText(tree)).not.toContain("Ask us to delete your account?");
    expect(findControl(tree, "Delete my account")).toBeDefined();
  });

  test("confirming sends the reason, shows 'Requested on <date>' with Cancel request, stops the location service and re-reads the rider", async () => {
    requestMock.mockResolvedValue({ requestedAt: "2026-09-25T10:00:00.000Z", alreadyRequested: false });
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    expect(getMeMock).toHaveBeenCalledTimes(1);

    await press(tree, "Delete my account");
    await typeInto(tree, "Why are you leaving? (optional)", "  moving to another city ");
    await press(tree, "Yes, request deletion");

    expect(requestMock).toHaveBeenCalledWith("  moving to another city ");
    expect(allText(tree)).toContain("Requested on 25 September 2026");
    expect(findControl(tree, "Cancel request")).toBeDefined();
    expect(findControl(tree, "Yes, request deletion")).toBeUndefined();
    expect(stopMock).toHaveBeenCalledTimes(1);
    // Every mounted `useRiderMe` is told to re-read: Home must stop saying "online".
    expect(getMeMock).toHaveBeenCalledTimes(2);
  });

  test("the server's 409 is shown verbatim, the confirm step stays open, and nothing is 'requested'", async () => {
    const sentence = "You still owe ₹450 in cash. Deposit it or have it deducted from a payout, then ask again.";
    requestMock.mockRejectedValue(new ApiError(409, "CONFLICT", sentence));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Delete my account");
    await press(tree, "Yes, request deletion");

    expect(allText(tree)).toContain(sentence);
    expect(allText(tree)).toContain("Ask us to delete your account?");
    expect(allText(tree)).not.toContain("Requested on");
    expect(stopMock).not.toHaveBeenCalled();
  });

  test("a 429 on the request (six asks-or-cancels an hour) is a plain sentence — nothing was changed — not the client's generic 'Too many requests'; the confirm step stays open and nothing is stopped or re-read", async () => {
    requestMock.mockRejectedValue(new ApiError(429, "RATE_LIMITED", "Too many requests. Try again in about 60 minute(s)."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Delete my account");
    await press(tree, "Yes, request deletion");

    expect(allText(tree)).toContain("You've asked or cancelled too many times in the last hour");
    expect(allText(tree)).toContain("Nothing was changed");
    expect(allText(tree)).not.toContain("Too many requests");
    expect(allText(tree)).not.toContain("minute(s)");
    expect(allText(tree)).toContain("Ask us to delete your account?");
    expect(allText(tree)).not.toContain("Requested on");
    expect(stopMock).not.toHaveBeenCalled();
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });

  test("a 429 on Cancel request says the same plain thing and leaves the open request on screen", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    cancelMock.mockRejectedValue(new ApiError(429, "RATE_LIMITED", "Too many requests just now — wait a moment and try again."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Cancel request");

    expect(allText(tree)).toContain("You've asked or cancelled too many times in the last hour");
    expect(allText(tree)).not.toContain("Too many requests");
    expect(allText(tree)).toContain("Requested on 24 September 2026");
    expect(findControl(tree, "Cancel request")).toBeDefined();
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });

  test("only a 429 gets that sentence: a 409 is still the server's own, and a dropped connection says what it says", async () => {
    requestMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));
    await press(tree, "Delete my account");
    await press(tree, "Yes, request deletion");
    expect(allText(tree)).toContain("You appear to be offline.");
    expect(allText(tree)).not.toContain("too many times");

    requestMock.mockRejectedValueOnce(new ApiError(409, "CONFLICT", "You have a delivery in progress — finish it first."));
    await press(tree, "Yes, request deletion");
    expect(allText(tree)).toContain("You have a delivery in progress — finish it first.");
    expect(allText(tree)).not.toContain("too many times");
  });

  test("a rider with an open request sees 'Requested on <date>' and Cancel request — and no way to file a second one", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    expect(allText(tree)).toContain("Requested on 24 September 2026");
    expect(findControl(tree, "Cancel request")).toBeDefined();
    expect(findControl(tree, "Delete my account")).toBeUndefined();
  });

  test("Cancel request calls the cancel route, says it was cancelled, and offers the delete button again", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    cancelMock.mockResolvedValue({ cancelled: true });
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Cancel request");

    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(allText(tree)).toContain("Your request was cancelled");
    expect(allText(tree)).not.toContain("Requested on");
    expect(findControl(tree, "Delete my account")).toBeDefined();
  });

  test("a cancel the server refuses keeps the request on screen with the server's sentence", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ deletionRequestedAt: "2026-09-24T10:00:00.000Z" }));
    cancelMock.mockRejectedValue(new ApiError(409, "CONFLICT", "An admin has already completed this request."));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    await press(tree, "Cancel request");

    expect(allText(tree)).toContain("An admin has already completed this request.");
    expect(allText(tree)).toContain("Requested on 24 September 2026");
  });

  test("a failed read of the rider is a Try again notice, not a delete button over unknown state; the copy section still works", async () => {
    getMeMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
    const { tree } = await renderScreen(React.createElement(YourDataScreen));

    expect(allText(tree)).toContain("We couldn't load your account details.");
    expect(findControl(tree, "Delete my account")).toBeUndefined();
    expect(requireControl(tree, "Get a copy of my data")).toBeDefined();

    getMeMock.mockResolvedValueOnce(makeRiderMe());
    await press(tree, "Try again");
    expect(findControl(tree, "Delete my account")).toBeDefined();
  });
});
