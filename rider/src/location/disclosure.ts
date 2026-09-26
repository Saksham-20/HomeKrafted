/**
 * Whether the rider has been shown the background-location disclosure
 * (`app/(app)/disclosure.tsx`) and pressed **Continue** on it, in this install.
 *
 * **Why it is stored.** Google Play's rule is that the prominent disclosure
 * "must appear before an app's location runtime permission" (docs/RIDER-PLAY-LISTING.md
 * §4.1). The app used to ask for foreground location first and show the
 * disclosure only before the background prompt, and the Permissions screen's
 * Fix button asked for both with no disclosure at all. Now the two functions that
 * raise a location prompt (`requestForegroundPermission`, `requestBackgroundPermission`
 * in `./service.ts`) refuse to, until this says yes — so no screen added later can
 * skip the disclosure by calling them.
 *
 * **What it is not.** It is not a reason to skip the disclosure when a permission is
 * missing: a rider who revoked "Allow all the time" in Settings, or who declined the
 * prompt once, sees the disclosure again before the OS asks again (`useDuty.goOnline`
 * routes to it whenever either permission is not granted). The flag decides whether a
 * prompt MAY appear at all; the permission state decides whether one is NEEDED.
 *
 * **Per install, on purpose.** AsyncStorage goes with the app, and so does the OS's
 * own permission state — the two answer the same question for the same phone. A
 * second rider on the same phone has the same OS grants and is shown the same
 * disclosure at the same point in the flow.
 *
 * **Fail toward showing it.** An unreadable or malformed record is "not accepted":
 * the cost is one more screen, the other direction is a prompt with no disclosure
 * before it. A *write* that fails does not strand the rider, though — the acceptance
 * is also held in memory for the rest of the process, so Continue still goes on to
 * ask; the next launch simply shows the screen once more.
 *
 * **Bump the `_v1` when the disclosure's meaning changes** (a new use of location, a
 * new recipient of it). An acceptance is of particular words; an old one must not stand
 * for text the rider never read. (`hkr_language_v1` and `hkr_push_registration_v1` are
 * versioned the same way.)
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { reportError } from "@/platform/reporter";

export const DISCLOSURE_STORAGE_KEY = "hkr_location_disclosure_v1";

/** A boolean with a stamp: `accepted` is what is checked, `at` (ISO 8601) is for a person reading the record. */
export interface DisclosureRecord {
  accepted: true;
  at: string;
}

/** Accepted since the process started — the fallback when AsyncStorage cannot be written. */
let acceptedThisProcess = false;

/** For a spec only: the in-memory latch is module state, and a spec that leaves it set would make the next one's "not accepted" untestable. */
export function resetDisclosureStateForTests(): void {
  acceptedThisProcess = false;
}

/** Pure. `null` for anything that is not exactly an accepted record — absent, unparseable, `accepted: false`, a bare `true`. */
export function parseDisclosureRecord(raw: string | null): DisclosureRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DisclosureRecord> | null;
    if (value && value.accepted === true && typeof value.at === "string" && value.at !== "") {
      return { accepted: true, at: value.at };
    }
  } catch {
    // Falls through: a record that cannot be read is not an acceptance.
  }
  return null;
}

/** Never throws. `false` means "show the disclosure first". */
export async function hasAcceptedDisclosure(): Promise<boolean> {
  if (acceptedThisProcess) return true;
  try {
    return parseDisclosureRecord(await AsyncStorage.getItem(DISCLOSURE_STORAGE_KEY)) !== null;
  } catch {
    return false;
  }
}

/**
 * Called by the disclosure screen's **Continue**, before anything is requested, and by nothing
 * else. Never throws: a storage failure is reported and the in-memory latch still holds.
 */
export async function recordDisclosureAccepted(now: Date = new Date()): Promise<void> {
  acceptedThisProcess = true;
  try {
    const record: DisclosureRecord = { accepted: true, at: now.toISOString() };
    await AsyncStorage.setItem(DISCLOSURE_STORAGE_KEY, JSON.stringify(record));
  } catch (err) {
    reportError(err, { where: "location.disclosure" });
  }
}
