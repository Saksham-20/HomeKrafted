import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ApiError } from "@/lib/api/http";
import { stripComments } from "@/lib/testing/strip-comments";
import type { AdminScope } from "@/lib/types";
import {
  DEFAULT_SAVE_FAILURE,
  NOTHING_SAVED_NOTE,
  RIDER_SETTING_OWNING_SCOPE,
  describeRiderSaveFailure,
  lockedHelper,
  permissionLabel,
  riderSettingAccess,
  withoutLockedErrors,
} from "./rider-setting-access";
import { RIDER_SETTING_FIELDS, RIDER_SETTING_WIRE, type RiderSettingField } from "./rider-settings";

/*
  Two rider settings need a second permission on the server, and a refused
  save stores nothing. These specs pin the screen's half of that: which
  fields it locks (and that unknown scopes lock nothing), that its map still
  matches the server's, that a refusal is shown as the server wrote it with the
  "nothing saved" line beside it, and — because the component cannot be
  rendered here (`jest.config.js`: node, no Testing Library) — that the
  component wires all of that up and never answers a refusal by resetting the
  form. Expected values are written out by hand.
*/

const CLIENT_ROOT = join(__dirname, "..", "..");
const read = (relative: string): string => readFileSync(join(CLIENT_ROOT, relative), "utf8");

const SETTINGS_ONLY: AdminScope[] = ["settings"];

describe("riderSettingAccess", () => {
  it("locks nothing when the account's scopes are not known — the server decides", () => {
    const access = riderSettingAccess(undefined);
    for (const field of RIDER_SETTING_FIELDS) expect(access[field]).toEqual({ locked: false });
  });

  it("locks the emergency number and the UPI id for an account holding only settings, and never the support phone", () => {
    expect(riderSettingAccess(SETTINGS_ONLY)).toEqual({
      supportPhone: { locked: false },
      emergencyPhone: {
        locked: true,
        scope: "riders",
        helper: "Needs the Riders & delivery permission. An admin who can grant access can add it.",
      },
      companyUpiId: {
        locked: true,
        scope: "finance",
        helper: "Needs the Wallet & payouts permission. An admin who can grant access can add it.",
      },
    });
  });

  it("unlocks exactly the field each extra permission owns", () => {
    expect(riderSettingAccess(["settings", "finance"])).toEqual({
      supportPhone: { locked: false },
      emergencyPhone: expect.objectContaining({ locked: true, scope: "riders" }),
      companyUpiId: { locked: false },
    });
    expect(riderSettingAccess(["settings", "riders"])).toEqual({
      supportPhone: { locked: false },
      emergencyPhone: { locked: false },
      companyUpiId: expect.objectContaining({ locked: true, scope: "finance" }),
    });
  });

  it("locks nothing for an account holding both extra permissions", () => {
    const access = riderSettingAccess(["settings", "finance", "riders", "users"]);
    for (const field of RIDER_SETTING_FIELDS) expect(access[field]).toEqual({ locked: false });
  });

  it("treats an empty list as holding nothing, not as unknown — the server refuses everything for it", () => {
    const access = riderSettingAccess([]);
    expect(access.supportPhone).toEqual({ locked: false });
    expect(access.emergencyPhone.locked).toBe(true);
    expect(access.companyUpiId.locked).toBe(true);
  });

  it("names the permissions the way the grant screen does", () => {
    expect(permissionLabel("finance")).toBe("Wallet & payouts");
    expect(permissionLabel("riders")).toBe("Riders & delivery");
    // A scope with no friendly label falls back to its own name rather than to nothing.
    expect(permissionLabel("catalog")).toBe("catalog");
    expect(lockedHelper("finance")).toBe("Needs the Wallet & payouts permission. An admin who can grant access can add it.");
  });

  it("uses the labels on the screen an admin is granted access from", () => {
    const grantScreen = stripComments(read("components/admin/UserDetailClient.tsx"));
    expect(grantScreen).toMatch(/value:\s*"finance",\s*label:\s*"Wallet & payouts"/);
    expect(grantScreen).toMatch(/value:\s*"riders",\s*label:\s*"Riders & delivery"/);
  });
});

describe("withoutLockedErrors", () => {
  it("drops the problems of fields the account cannot edit, and keeps the rest", () => {
    const errors = {
      supportPhone: "support problem",
      emergencyPhone: "emergency problem",
      companyUpiId: "upi problem",
    };
    expect(withoutLockedErrors(errors, riderSettingAccess(SETTINGS_ONLY))).toEqual({ supportPhone: "support problem" });
    expect(withoutLockedErrors(errors, riderSettingAccess(["settings", "finance"]))).toEqual({
      supportPhone: "support problem",
      companyUpiId: "upi problem",
    });
    expect(withoutLockedErrors(errors, riderSettingAccess(undefined))).toEqual(errors);
    expect(withoutLockedErrors({}, riderSettingAccess(SETTINGS_ONLY))).toEqual({});
  });
});

describe("the map is the server's map", () => {
  const server = stripComments(read("../server/src/rider/rider-contact-settings.ts"));

  /** `'rider.companyUpiId': 'finance'` pairs out of the server's RIDER_SETTING_OWNING_SCOPE literal. */
  function serverOwners(): Partial<Record<RiderSettingField, string>> {
    const body = /RIDER_SETTING_OWNING_SCOPE\s*=\s*\{([^}]*)\}/.exec(server)?.[1] ?? "";
    const owners: Partial<Record<RiderSettingField, string>> = {};
    for (const match of body.matchAll(/'(rider\.[A-Za-z]+)'\s*:\s*'([a-z]+)'/g)) {
      const field = RIDER_SETTING_FIELDS.find((candidate) => RIDER_SETTING_WIRE[candidate] === match[1]);
      if (field) owners[field] = match[2];
    }
    return owners;
  }

  it("names the same section for the same field", () => {
    expect(serverOwners()).toEqual({ emergencyPhone: "riders", companyUpiId: "finance" });
    expect(RIDER_SETTING_OWNING_SCOPE).toEqual(serverOwners());
  });

  it("knows the same three settings the server stores", () => {
    const keys = /RIDER_SETTING_KEYS\s*=\s*\[([^\]]*)\]/.exec(server)?.[1] ?? "";
    const serverKeys = [...keys.matchAll(/'(rider\.[A-Za-z]+)'/g)].map((match) => match[1]);
    expect(serverKeys).toEqual(RIDER_SETTING_FIELDS.map((field) => RIDER_SETTING_WIRE[field]));
  });
});

describe("describeRiderSaveFailure", () => {
  // The two sentences `riderSettingScopeRefusal` sends with a 403, as it words them.
  const UPI_REFUSAL =
    "The company UPI id is where riders send their cash deposits, so changing it needs the finance section as well as settings. Ask an admin with the users scope to add it.";
  const EMERGENCY_REFUSAL =
    "The emergency number is what a rider’s SOS button dials, so changing it needs the riders section as well as settings. Ask an admin with the users scope to add it.";

  it("uses sentences the server really sends", () => {
    const server = read("../server/src/rider/rider-contact-settings.ts");
    expect(server).toContain(UPI_REFUSAL);
    expect(server).toContain(EMERGENCY_REFUSAL);
  });

  it.each([
    ["the UPI refusal", UPI_REFUSAL],
    ["the emergency-number refusal", EMERGENCY_REFUSAL],
  ])("shows %s exactly as the server wrote it, and says nothing was saved", (_name, sentence) => {
    const failure = describeRiderSaveFailure(new ApiError(403, "FORBIDDEN", sentence));
    expect(failure.sentence).toBe(sentence);
    expect(failure.note).toBe(NOTHING_SAVED_NOTE);
  });

  it("says the same of a refused value (400): the sentence verbatim, and nothing saved", () => {
    const sentence = "The rider support phone must be an international number such as +911800123456 (leave it blank to remove it).";
    expect(describeRiderSaveFailure(new ApiError(400, "BAD_REQUEST", sentence))).toEqual({
      sentence,
      note: NOTHING_SAVED_NOTE,
    });
  });

  it("says the fields the admin may change were not saved either, and that what they typed is still on screen", () => {
    expect(NOTHING_SAVED_NOTE).toMatch(/^Nothing in this section was saved\./);
    expect(NOTHING_SAVED_NOTE).toMatch(/whole or not at all/);
    expect(NOTHING_SAVED_NOTE).toMatch(/fields you are allowed to change were not saved either/);
    expect(NOTHING_SAVED_NOTE).toMatch(/What you typed is still here/);
  });

  it("does not trim or reword the sentence", () => {
    const sentence = "  Odd spacing, kept.  ";
    expect(describeRiderSaveFailure(new ApiError(403, "FORBIDDEN", sentence)).sentence).toBe(sentence);
  });

  it("claims nothing about whether the save landed when there was no answer, or the server failed", () => {
    expect(describeRiderSaveFailure(new ApiError(0, "NETWORK_ERROR", "We couldn’t reach the server."))).toEqual({
      sentence: "We couldn’t reach the server.",
      note: null,
    });
    expect(describeRiderSaveFailure(new ApiError(503, "ERROR", "Something went wrong (reference ab12cd34)"))).toEqual({
      sentence: "Something went wrong (reference ab12cd34)",
      note: null,
    });
  });

  it("reads the fallback for anything with no server sentence", () => {
    expect(describeRiderSaveFailure(undefined)).toEqual({ sentence: DEFAULT_SAVE_FAILURE, note: null });
    expect(describeRiderSaveFailure("boom")).toEqual({ sentence: DEFAULT_SAVE_FAILURE, note: null });
    expect(describeRiderSaveFailure(new ApiError(403, "FORBIDDEN", ""))).toEqual({
      sentence: DEFAULT_SAVE_FAILURE,
      note: NOTHING_SAVED_NOTE,
    });
    expect(describeRiderSaveFailure(null, "custom")).toEqual({ sentence: "custom", note: null });
    // A raw error is not a sentence anybody wrote for this screen — `apiErrorMessage`'s rule, kept.
    expect(describeRiderSaveFailure(new SyntaxError("Unexpected token < in JSON"))).toEqual({
      sentence: DEFAULT_SAVE_FAILURE,
      note: null,
    });
  });
});

describe("the rider section wires it up", () => {
  const SECTION = stripComments(read("components/admin/settings/RiderSettingsSection.tsx"));

  /** The `{ … }` body that follows the first `opener`, braces balanced. */
  function blockAfter(source: string, opener: string): string {
    const start = source.indexOf(opener);
    if (start < 0) throw new Error(`"${opener}" not found`);
    const open = source.indexOf("{", start);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
      if (source[i] === "{") depth += 1;
      else if (source[i] === "}") {
        depth -= 1;
        if (depth === 0) return source.slice(open + 1, i);
      }
    }
    throw new Error(`"${opener}" is not closed`);
  }

  /** The `<Input … />` tag that carries `ref={name}`. */
  function inputTag(name: string): string {
    const match = new RegExp(`<Input\\s+ref=\\{${name}\\}[\\s\\S]*?/>`).exec(SECTION);
    if (!match) throw new Error(`<Input ref={${name}} …/> not found`);
    return match[0];
  }

  it("reads the admin's scopes from the session and treats a missing list as unknown", () => {
    expect(SECTION).toContain("riderSettingAccess(user?.adminScopes)");
  });

  it("disables the emergency phone and the UPI id by their own access, and the support phone never", () => {
    expect(inputTag("emergencyRef")).toContain("disabled={access.emergencyPhone.locked}");
    expect(inputTag("upiRef")).toContain("disabled={access.companyUpiId.locked}");
    expect(inputTag("supportRef")).not.toMatch(/disabled=/);
  });

  it("prints the permission a locked field needs beside it", () => {
    expect(SECTION).toContain("<LockedNote access={access.emergencyPhone} />");
    expect(SECTION).toContain("<LockedNote access={access.companyUpiId} />");
    expect(SECTION).toMatch(/<strong className=\{styles\.locked\}>\{access\.helper\}<\/strong>/);
  });

  it("does not let a locked field's stored value stop the admin saving the ones they can change", () => {
    expect(SECTION).toContain("withoutLockedErrors(validateRiderSettings(draft), access)");
  });

  it("shows the server's sentence, unmodified, in a danger Notice (which is role=alert), with the nothing-saved line under it", () => {
    expect(SECTION).toMatch(/<Notice tone="danger">\s*<p className=\{styles\.failureSentence\}>\{error\.sentence\}<\/p>/);
    expect(SECTION).toMatch(/\{error\.note && <p className=\{styles\.failureNote\}>\{error\.note\}<\/p>\}/);
    // And the primitive really does announce a danger notice.
    expect(stripComments(read("components/portal/Notice.tsx"))).toMatch(/role=\{tone === "danger" \? "alert"/);
  });

  it("answers a failed save by describing it — and by touching nothing the admin typed", () => {
    // The catch that follows the save call — the earlier one belongs to the load effect.
    const afterSave = SECTION.slice(SECTION.indexOf("updateRiderContactSettings(changed)"));
    const failed = blockAfter(afterSave, "catch (caught)");
    expect(failed).toContain("describeRiderSaveFailure(caught)");
    for (const reset of ["setDraft(", "setStored(", "setShown(", "setLoading(", "setReloadToken(", "setUnavailable("]) {
      expect({ reset, present: failed.includes(reset) }).toEqual({ reset, present: false });
    }
    // The only state a refusal may write is the message and the busy flag.
    expect(failed).toContain("setError(");
  });
});
