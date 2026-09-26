/**
 * What this phone last told the server: which token, for which rider, and when.
 * Held in AsyncStorage so a cold start does not repeat a `PUT` the server already has,
 * and read by sign-out so it knows which token to hand back.
 *
 * **Per rider, not per phone.** The record carries the user id it was made for, and the
 * "already told the server" answer is only ever `true` for the same rider *and* the same
 * token. A phone passed from one rider to the next within a day would otherwise skip the
 * second rider's registration — the server would go on pushing that rider's offers to
 * the first rider's session, or nobody's. (The server moves a token to whoever registers
 * it last, so registering again is exactly the fix.) Sign-out clears the record too.
 *
 * **A failed read is "we do not know", which means "tell the server again".** One
 * redundant `PUT` is the cheap direction; skipping a needed one is the expensive one.
 * A failed *write* after a successful `PUT` is the caller's to report (`register.ts`).
 *
 * No React Native or Expo import beyond AsyncStorage, so sign-out can read it without
 * pulling in the notifications module.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export const REGISTRATION_KEY = "hkr_push_registration_v1";

/** The same token for the same rider is not sent again for a day. Hand-checked at 23 h 59 min 59.999 s and at exactly 24 h in `test/pushRegister.spec.ts`. */
export const REREGISTER_AFTER_MS = 24 * 60 * 60 * 1000;

export interface RegistrationRecord {
  token: string;
  /** Epoch milliseconds of the `PUT` that succeeded. */
  at: number;
  userId: string;
}

/**
 * Whether the server already has this token for this rider, recently enough to skip. A
 * record from the future (a clock set back) is not fresh: re-sending is the safe direction.
 */
export function isFresh(record: RegistrationRecord | null, token: string, userId: string, now: number): boolean {
  if (!record) return false;
  if (record.token !== token || record.userId !== userId) return false;
  const age = now - record.at;
  return age >= 0 && age < REREGISTER_AFTER_MS;
}

function parseRecord(raw: string | null): RegistrationRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<RegistrationRecord> | null;
    if (
      value &&
      typeof value.token === "string" &&
      value.token !== "" &&
      typeof value.userId === "string" &&
      value.userId !== "" &&
      typeof value.at === "number" &&
      Number.isFinite(value.at)
    ) {
      return { token: value.token, at: value.at, userId: value.userId };
    }
  } catch {
    // Not JSON: treated as no record.
  }
  return null;
}

/** Never throws. */
export async function readRegistration(): Promise<RegistrationRecord | null> {
  try {
    return parseRecord(await AsyncStorage.getItem(REGISTRATION_KEY));
  } catch {
    return null;
  }
}

/** Rejects when the write fails — the caller reports it. */
export function writeRegistration(record: RegistrationRecord): Promise<void> {
  return AsyncStorage.setItem(REGISTRATION_KEY, JSON.stringify(record));
}

/** Never throws: a record that cannot be removed is one the `userId` check already makes harmless. */
export async function clearRegistration(): Promise<void> {
  try {
    await AsyncStorage.removeItem(REGISTRATION_KEY);
  } catch {
    // See above.
  }
}
