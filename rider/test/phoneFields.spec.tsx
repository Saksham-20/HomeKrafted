/**
 * The two places a rider types a phone number — the login box and the
 * emergency-contact field — must not be stricter than the server (contract
 * mismatch 6: `098450 12345` and `0091 98450 12345` left a rider at a dead
 * button over a number the server takes). The unit rules live in
 * `validators.spec.ts`; this proves the buttons.
 */
import React from "react";

import { requestOtp } from "@/api/auth";
import { getMe, updateApplication } from "@/api/rider";
import Login from "../app/login";
import EmergencyStep from "../app/(onboarding)/emergency";
import { makeRiderMe } from "./fixtures";
import { allText, isDisabled, press, renderScreen, requireControl, typeInto } from "./render";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ user: { phone: "+919876543210" }, signIn: jest.fn(), signOut: jest.fn() }),
}));
jest.mock("@/api/auth", () => ({ requestOtp: jest.fn(async () => ({ message: "sent" })), verifyOtp: jest.fn() }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), updateApplication: jest.fn(), enrolRider: jest.fn() }));

const requestOtpMock = requestOtp as jest.Mock;
const updateMock = updateApplication as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (getMe as jest.Mock).mockResolvedValue(makeRiderMe({ status: "applied" }));
  updateMock.mockResolvedValue(makeRiderMe({ status: "applied" }));
});

describe("the login box", () => {
  test.each([
    ["the 0 trunk prefix", "098450 12345"],
    ["the 0091 prefix", "0091 98450 12345"],
    ["+91", "+91 98450 12345"],
    ["a plain number", "98450 12345"],
  ])("a number typed with %s enables Send me a code, and exactly what was typed goes to the server", async (_how, typed) => {
    const { tree } = await renderScreen(React.createElement(Login));
    await typeInto(tree, "Mobile number", typed);

    expect(isDisabled(requireControl(tree, "Send me a code"))).toBe(false);
    await press(tree, "Send me a code");

    expect(requestOtpMock).toHaveBeenCalledWith(typed);
  });

  test.each([
    ["a digit short", "98450 1234"],
    ["a national number that cannot start with 0", "0988776655"],
    ["letters", "abc"],
    ["nothing at all", ""],
  ])("%s (%s) leaves Send me a code off", async (_why, typed) => {
    const { tree } = await renderScreen(React.createElement(Login));
    await typeInto(tree, "Mobile number", typed);

    expect(isDisabled(requireControl(tree, "Send me a code"))).toBe(true);
  });
});

describe("the emergency-contact field", () => {
  async function fill(phone: string) {
    const rendered = await renderScreen(React.createElement(EmergencyStep));
    await typeInto(rendered.tree, "Their name", "Meena Kumar");
    await typeInto(rendered.tree, "Relation to you", "Mother");
    await typeInto(rendered.tree, "Their phone number", phone);
    return rendered;
  }

  test.each([
    ["the 0 trunk prefix", "098450 12345"],
    ["the 0091 prefix", "0091 98450 12345"],
    ["a landline in its STD form", "0172 270 0000"],
    ["a landline-shaped number with a leading 5", "5988776655"],
  ])("a number typed with %s enables Continue and is saved as typed (trimmed) — the server parses it", async (_how, typed) => {
    const { tree } = await fill(`  ${typed}  `);

    expect(isDisabled(requireControl(tree, "Continue"))).toBe(false);
    await press(tree, "Continue");

    expect(updateMock).toHaveBeenCalledWith({ emergencyName: "Meena Kumar", emergencyRelation: "Mother", emergencyPhone: typed });
  });

  test.each([
    ["with the 0 trunk prefix", "098765 43210"],
    ["with 0091", "0091 98765 43210"],
    ["with +91", "+91 98765 43210"],
  ])("the rider's own number %s is refused with the sentence, and Continue stays off — the server refuses it too", async (_how, typed) => {
    const { tree } = await fill(typed);

    expect(allText(tree)).toContain("This has to be someone else's number, not your own.");
    expect(isDisabled(requireControl(tree, "Continue"))).toBe(true);
    expect(updateMock).not.toHaveBeenCalled();
  });

  test("a number with a digit missing keeps Continue off", async () => {
    const { tree } = await fill("98450 1234");

    expect(isDisabled(requireControl(tree, "Continue"))).toBe(true);
  });
});
