/**
 * Who may change which rider setting on `/admin/settings`, and what a
 * refused save says (R4 round 3).
 *
 * **The server is the gate; this file is the courtesy.** `PATCH
 * /admin/settings` needs the `settings` section, and a *change* to two of the
 * three rider values needs a second one because of what they control: the
 * company UPI id is where every rider's cash deposit is sent (`finance`), the
 * emergency number is what the SOS button dials (`riders`). The support phone
 * needs `settings` alone. The server states this in
 * `server/src/rider/rider-contact-settings.ts#RIDER_SETTING_OWNING_SCOPE` and
 * answers a change it does not cover with a **403 and a sentence**. This file
 * mirrors the map so the screen can say so *before* somebody types into a field
 * the server will refuse — a drift costs a field that is locked when it need
 * not be, or a refusal the server words itself, never access. A spec reads the
 * server's map and compares.
 *
 * **Unknown scopes fail open.** `undefined` is an account that predates the
 * field on a client that has not reloaded (`AdminShell` reads it the same way):
 * the fields are offered and the server's sentence is read if it refuses. An
 * empty list is not unknown — it means the account holds nothing, and the
 * server refuses everything for it.
 *
 * **A refusal is all-or-nothing on the server**, so the screen says so.
 * `AdminSettingsService.update` checks every value and every scope before it
 * writes anything, then writes the rider values in one transaction. An admin
 * who changed a phone number they may change and a UPI id they may not is
 * refused for both, and a sentence naming only the UPI id would leave them
 * believing the phone number was saved.
 *
 * Pure: no clock, no network, no React.
 */
import type { AdminScope } from "@/lib/types";
import { RIDER_SETTING_FIELDS, type RiderSettingErrors, type RiderSettingField } from "./rider-settings";

/**
 * The section that owns a field **on top of `settings`**. A field with no entry
 * needs `settings` alone. Mirror of the server's `RIDER_SETTING_OWNING_SCOPE`.
 */
export const RIDER_SETTING_OWNING_SCOPE: Readonly<Partial<Record<RiderSettingField, AdminScope>>> = {
  emergencyPhone: "riders",
  companyUpiId: "finance",
};

/**
 * The name an admin sees for a section — the label on the grant screen
 * (`UserDetailClient`'s `ADMIN_SCOPES`), so "Needs the Wallet & payouts
 * permission" names something they can find and ask for. A spec pins both.
 */
const PERMISSION_LABEL: Readonly<Partial<Record<AdminScope, string>>> = {
  finance: "Wallet & payouts",
  riders: "Riders & delivery",
};

export function permissionLabel(scope: AdminScope): string {
  return PERMISSION_LABEL[scope] ?? scope;
}

export type RiderSettingAccess =
  | { locked: false }
  | {
      locked: true;
      /** The section the field needs beyond `settings`. */
      scope: AdminScope;
      /** What to print beside the disabled field. */
      helper: string;
    };

export type RiderSettingAccessMap = Record<RiderSettingField, RiderSettingAccess>;

/** The sentence beside a field the account cannot change — says which permission, and who can add it. */
export function lockedHelper(scope: AdminScope): string {
  return `Needs the ${permissionLabel(scope)} permission. An admin who can grant access can add it.`;
}

/**
 * Which of the three fields this admin can change. `undefined` scopes — not
 * known — leave every field open; the server decides.
 */
export function riderSettingAccess(scopes: readonly AdminScope[] | undefined): RiderSettingAccessMap {
  const access = {} as RiderSettingAccessMap;
  for (const field of RIDER_SETTING_FIELDS) {
    const needed = RIDER_SETTING_OWNING_SCOPE[field];
    access[field] =
      scopes === undefined || needed === undefined || scopes.includes(needed)
        ? { locked: false }
        : { locked: true, scope: needed, helper: lockedHelper(needed) };
  }
  return access;
}

/**
 * The validation problems of the fields this admin can actually edit. A field
 * that is locked shows what the server holds and cannot be corrected here, so a
 * stored value the (looser) client check dislikes must not stop the admin
 * saving the ones they can change.
 */
export function withoutLockedErrors(errors: RiderSettingErrors, access: RiderSettingAccessMap): RiderSettingErrors {
  const kept: RiderSettingErrors = {};
  for (const field of RIDER_SETTING_FIELDS) {
    const problem = errors[field];
    if (problem !== undefined && !access[field].locked) kept[field] = problem;
  }
  return kept;
}

/**
 * What a failed save puts on the screen: the server's own sentence, and — when
 * the server refused the request — the line saying what a refusal means here.
 */
export interface RiderSaveFailure {
  /** The server's sentence, exactly as it came (or the fallback when there was none). */
  sentence: string;
  /** Present for a refusal (any 4xx): nothing was written. `null` when we cannot say. */
  note: string | null;
}

export const DEFAULT_SAVE_FAILURE = "That did not save. Try again.";

/**
 * Printed under a refusal. True because the server validates every value and
 * every scope before it writes, and writes the lot in one transaction — so a
 * refused save stored none of it. It also says the screen kept what was typed,
 * which is true because a failed save never touches the draft.
 */
export const NOTHING_SAVED_NOTE =
  "Nothing in this section was saved. The server takes a save whole or not at all, so the fields you are allowed to change were not saved either. What you typed is still here: fix or undo what the message points at, then save again.";

function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function messageOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" && message !== "" ? message : undefined;
  }
  return undefined;
}

/**
 * The words for a failed rider-settings save.
 *
 * **The sentence is never edited.** `ApiError.message` is what the server said —
 * "The company UPI id … needs the finance section as well as settings. Ask an
 * admin with the users scope to add it." — and is the only thing that says what
 * to do next (M36). A failure with no server sentence (an error that is not an
 * `ApiError`, or one with an empty message) reads `fallback`.
 *
 * **Only a 4xx is called "nothing saved".** A refusal is decided before any
 * write. No response or a 5xx is different: the request may have reached the
 * database, and the screen does not claim either outcome.
 */
export function describeRiderSaveFailure(error: unknown, fallback: string = DEFAULT_SAVE_FAILURE): RiderSaveFailure {
  const status = statusOf(error);
  // Only an `ApiError` (it carries a status) has a sentence somebody wrote for
  // this screen; a raw `SyntaxError` or `TypeError` would put "Unexpected token
  // <" in front of an admin. `apiErrorMessage` has always drawn that line.
  const sentence = status === undefined ? fallback : (messageOf(error) ?? fallback);
  const refused = status !== undefined && status >= 400 && status < 500;
  return { sentence, note: refused ? NOTHING_SAVED_NOTE : null };
}
