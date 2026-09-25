/**
 * What the SOS control tells a rider, in each of its three outcomes
 * (docs/RIDER-APP.md R4): sent, already sent, and — the one that must never
 * be quiet — NOT sent. Expected sentences are the ones a rider reads,
 * written out by hand.
 */
import React, { act } from "react";
import { Linking } from "react-native";

import { ApiError } from "@/api/http";
import { sendSos } from "@/api/sos";
import type { SosResponse } from "@/api/types";
import { getQuickFix } from "@/location/service";
import { SosButton } from "@/components/SosButton";
import { allText, findControl, flush, press, renderScreen } from "./render";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock("@/api/sos", () => ({ sendSos: jest.fn() }));
// Only the quick fix exists here: if SosButton reached for the slow,
// high-accuracy `getCurrentFix` it would be undefined and the send would fail.
jest.mock("@/location/service", () => ({ getQuickFix: jest.fn() }));

const sendMock = sendSos as jest.Mock;
const quickFixMock = getQuickFix as jest.Mock;
let openURL: jest.SpyInstance;

const SENT: SosResponse = {
  id: "sos1",
  status: "open",
  createdAt: "2026-09-25T09:00:00.000Z",
  emergencyContactPhone: "112",
  supportPhone: null,
  duplicate: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  quickFixMock.mockResolvedValue({ lat: 30.7419, lng: 76.7906 });
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

async function openAndSend() {
  const rendered = await renderScreen(React.createElement(SosButton, { jobId: "job1" }));
  await press(rendered.tree, "SOS");
  await press(rendered.tree, "Send SOS");
  return rendered;
}

test("pressing SOS asks for confirmation first and sends nothing until it is given", async () => {
  const { tree } = await renderScreen(React.createElement(SosButton, { jobId: "job1" }));
  await press(tree, "SOS");
  expect(allText(tree)).toContain("Send an SOS?");
  expect(sendMock).not.toHaveBeenCalled();
  await press(tree, "Cancel");
  expect(sendMock).not.toHaveBeenCalled();
  expect(findControl(tree, "SOS")).toBeDefined();
});

test("sent: says 'Alert sent to Homekrafted', took a QUICK fix and the job id, and offers to call the number the server named", async () => {
  sendMock.mockResolvedValue({ ...SENT, emergencyContactPhone: "1098" });
  const { tree } = await openAndSend();

  expect(quickFixMock).toHaveBeenCalledTimes(1);
  expect(sendMock).toHaveBeenCalledWith({ lat: 30.7419, lng: 76.7906, jobId: "job1" });
  expect(allText(tree)).toContain("Alert sent to Homekrafted");
  expect(allText(tree)).not.toContain("NOT sent");
  expect(openURL).not.toHaveBeenCalled();

  await press(tree, "Call 1098");
  expect(openURL).toHaveBeenCalledWith("tel:1098");
});

test("the SOS waits at most 2 seconds for a position — the server falls back to the newest ping, so an alert is never held for a cold GPS", async () => {
  sendMock.mockResolvedValue(SENT);
  await openAndSend();

  // 2000 ms, written out by hand. The old default was 8000: eight seconds on "Sending…" with nothing raised.
  expect(quickFixMock).toHaveBeenCalledWith(2000);
});

test("sent: when the server's number is not 112 (the rider's own emergency contact), 112 is offered as well — never only a relative", async () => {
  sendMock.mockResolvedValue({ ...SENT, emergencyContactPhone: "+91 91234 56780" });
  const { tree } = await openAndSend();

  await press(tree, "Call +91 91234 56780");
  expect(openURL).toHaveBeenLastCalledWith("tel:+919123456780");
  await press(tree, "Call 112");
  expect(openURL).toHaveBeenLastCalledWith("tel:112");
});

test("sent: when the server's number IS 112 there is exactly one Call 112 button, not two", async () => {
  sendMock.mockResolvedValue(SENT);
  const { tree } = await openAndSend();

  expect(allText(tree).split("Call 112").length - 1).toBe(1);
});

test("sent with no fix: the SOS still goes, with no coordinates at all — never 0,0", async () => {
  quickFixMock.mockResolvedValue(null);
  sendMock.mockResolvedValue(SENT);
  await openAndSend();

  const body = sendMock.mock.calls[0][0] as { lat?: number; lng?: number; jobId?: string };
  expect(body.lat).toBeUndefined();
  expect(body.lng).toBeUndefined();
  expect(body.jobId).toBe("job1");
});

test("sent: a support number is offered only when the server sent one", async () => {
  sendMock.mockResolvedValueOnce(SENT);
  const first = await openAndSend();
  expect(findControl(first.tree, "Call support")).toBeUndefined();

  sendMock.mockResolvedValueOnce({ ...SENT, supportPhone: "+91 98765 43210" });
  const second = await openAndSend();
  await press(second.tree, "Call support");
  expect(openURL).toHaveBeenLastCalledWith("tel:+919876543210");
});

test("already sent: says so, instead of claiming a fresh alert went out", async () => {
  sendMock.mockResolvedValue({ ...SENT, duplicate: true });
  const { tree } = await openAndSend();

  expect(allText(tree)).toContain("Alert already sent a moment ago");
  expect(allText(tree)).not.toContain("Alert sent to Homekrafted");
  expect(findControl(tree, "Call 112")).toBeDefined();
});

test("already sent: the server's duplicate window is TEN minutes, so the body never claims it was two — it says the alert is from the last few minutes", async () => {
  sendMock.mockResolvedValue({ ...SENT, duplicate: true });
  const { tree } = await openAndSend();

  expect(allText(tree)).toContain("We already have your alert from the last few minutes, so we haven't sent a second one.");
  expect(allText(tree)).not.toMatch(/two minutes|2 minutes/i);
});

test("the follow-up opens a ticket already filed under 'Safety or an accident'", async () => {
  sendMock.mockResolvedValue(SENT);
  const { tree } = await openAndSend();

  await press(tree, "Tell support what happened");
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/account/tickets/new",
    params: { category: "safety_accident" },
  });
});

test("NOT sent: the screen says nobody was alerted and offers Call 112 and Try again on the spot", async () => {
  sendMock.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "You appear to be offline. Check your connection and try again."));
  const { tree } = await openAndSend();

  expect(allText(tree)).toContain("Your alert was NOT sent");
  expect(allText(tree)).toContain("nobody has been alerted");
  expect(allText(tree)).toContain("You appear to be offline");
  expect(allText(tree)).not.toContain("Alert sent to Homekrafted");
  expect(findControl(tree, "Call 112")).toBeDefined();
  expect(findControl(tree, "Try again")).toBeDefined();
});

test("NOT sent: 112 is a constant, never read from a server that just failed to answer, and the dialler opens by itself only the first time", async () => {
  sendMock.mockRejectedValue(new ApiError(500, "ERROR", "boom"));
  const { tree } = await openAndSend();

  // triggerSos's own fallback opened the dialler once, with 112.
  expect(openURL).toHaveBeenCalledTimes(1);
  expect(openURL).toHaveBeenLastCalledWith("tel:112");

  // Try again sends again; a second failure must not throw the dialler up over the screen again.
  await press(tree, "Try again");
  expect(sendMock).toHaveBeenCalledTimes(2);
  expect(allText(tree)).toContain("Your alert was NOT sent");
  expect(openURL).toHaveBeenCalledTimes(1);

  // The button is always there.
  await press(tree, "Call 112");
  expect(openURL).toHaveBeenCalledTimes(2);
});

test("NOT sent, a later SOS press in the same screen: the dialler opens by itself on that press's first failure too — the once-only rule is per press, not per screen", async () => {
  sendMock.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "offline"));
  const { tree } = await openAndSend();
  expect(openURL).toHaveBeenCalledTimes(1);

  // Same press: Try again does not throw the dialler up a second time.
  await press(tree, "Try again");
  expect(openURL).toHaveBeenCalledTimes(1);

  // Hours later on the same job screen: a brand-new press, offline again.
  await press(tree, "Close");
  await press(tree, "SOS");
  await press(tree, "Send SOS");

  expect(allText(tree)).toContain("Your alert was NOT sent");
  expect(openURL).toHaveBeenCalledTimes(2);
  expect(openURL).toHaveBeenLastCalledWith("tel:112");
});

test("a press that ended in 'sent' does not use up the next press's automatic 112", async () => {
  sendMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
  sendMock.mockResolvedValueOnce(SENT);
  const { tree } = await openAndSend();
  expect(openURL).toHaveBeenCalledTimes(1);
  await press(tree, "Try again");
  expect(allText(tree)).toContain("Alert sent to Homekrafted");
  await press(tree, "Close");

  sendMock.mockRejectedValueOnce(new ApiError(500, "ERROR", "boom"));
  await press(tree, "SOS");
  await press(tree, "Send SOS");

  expect(allText(tree)).toContain("Your alert was NOT sent");
  expect(openURL).toHaveBeenCalledTimes(2);
});

test("NOT sent, then Try again succeeds: the screen moves on to 'sent' and stops saying it failed", async () => {
  sendMock.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR", "offline"));
  sendMock.mockResolvedValueOnce(SENT);
  const { tree } = await openAndSend();
  expect(allText(tree)).toContain("Your alert was NOT sent");

  await press(tree, "Try again");
  expect(allText(tree)).toContain("Alert sent to Homekrafted");
  expect(allText(tree)).not.toContain("NOT sent");
});

/** A promise the test settles by hand, so "Sending…" is a state that can be looked at rather than a moment that has passed. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("while the alert is still sending", () => {
  test("Call 112 is on screen from the first moment — the rider is never left with only 'Sending…' — and it dials 112", async () => {
    const pending = deferred<SosResponse>();
    sendMock.mockReturnValue(pending.promise);
    const { tree } = await openAndSend();

    expect(allText(tree)).toContain("Sending…");
    expect(allText(tree)).toContain("call 112");
    expect(allText(tree)).not.toContain("Alert sent to Homekrafted");
    expect(findControl(tree, "Call 112")).toBeDefined();
    expect(openURL).not.toHaveBeenCalled();

    await press(tree, "Call 112");
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenLastCalledWith("tel:112");

    await act(async () => {
      pending.resolve(SENT);
    });
    await flush();
    expect(allText(tree)).toContain("Alert sent to Homekrafted");
  });

  test("a rider who already called 112 during the send is not handed the dialler a second time when that send then fails", async () => {
    const pending = deferred<SosResponse>();
    sendMock.mockReturnValue(pending.promise);
    const { tree } = await openAndSend();

    await press(tree, "Call 112");
    expect(openURL).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.reject(new ApiError(0, "TIMEOUT", "We didn't hear back from Homekrafted in time."));
    });
    await flush();

    expect(allText(tree)).toContain("Your alert was NOT sent");
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  test("with no press of Call 112 during the send, a failed send still opens the dialler by itself, exactly once (the automatic 112 is unchanged)", async () => {
    const pending = deferred<SosResponse>();
    sendMock.mockReturnValue(pending.promise);
    await openAndSend();

    await act(async () => {
      pending.reject(new ApiError(0, "TIMEOUT", "We didn't hear back from Homekrafted in time."));
    });
    await flush();

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenLastCalledWith("tel:112");
  });
});
