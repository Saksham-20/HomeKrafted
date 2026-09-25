/**
 * Opening a phone dialler or a web page — the one place the app does it.
 *
 * `Linking.openURL` rejects when nothing on the device can handle the
 * URL (no browser, a restricted profile) and, on some Android builds,
 * resolves without doing anything. Every caller that shows a document link
 * therefore gets a boolean back and owes the rider a visible fallback —
 * the URL itself, as text they can copy — rather than a button that
 * silently does nothing.
 *
 * `open` is injectable so a spec can prove the fallback path without a
 * device.
 */
import { Linking } from "react-native";

type Opener = (url: string) => Promise<unknown>;

/** `tel:` target for a display number: digits and a leading `+` only ("+91 80 4718 2020" → "tel:+918047182020"). */
export function telUrl(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

/** A server-supplied document link is opened only when it is https — anything else is shown as text instead. */
export function isHttpsUrl(url: string): boolean {
  return /^https:\/\/[^\s]+$/i.test(url.trim());
}

/** `true` when the OS took the URL, `false` when it could not or the URL is not an https link. Never throws. */
export async function openDocument(url: string, open: Opener = (u) => Linking.openURL(u)): Promise<boolean> {
  if (!isHttpsUrl(url)) return false;
  try {
    await open(url.trim());
    return true;
  } catch {
    return false;
  }
}

/** `true` when the dialler was handed the number. Never throws. */
export async function dialPhone(phone: string, open: Opener = (u) => Linking.openURL(u)): Promise<boolean> {
  try {
    await open(telUrl(phone));
    return true;
  } catch {
    return false;
  }
}
