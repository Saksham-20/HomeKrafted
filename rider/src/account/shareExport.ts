/**
 * Hand the rider's data export to the OS share sheet — React Native's own
 * `Share`, no file, no native module (the native-module ledger is closed
 * for R4). The JSON is pretty-printed into the share message so it lands
 * in a notes app, a mail draft or a chat as something a person can read.
 *
 * The trade-off is size: `Share.share({ message })` is a string handed to
 * an Android intent, and a very large one can exceed the platform's
 * transaction limit. A rider's export (profile, consents, job history,
 * cash, payouts, tickets) is text; if a long-serving rider's ever does
 * not fit, the fix is writing a file and sharing that — a native module
 * this milestone does not have. A failure to open the sheet is reported to
 * the rider (`data.exportShareFailed`), never swallowed.
 */
import { Share } from "react-native";

import type { RiderDataExport } from "@/api/types";

export type ShareOutcome = "shared" | "dismissed";

type ShareFn = (content: { title?: string; message: string }) => Promise<{ action: string }>;

export function exportToText(data: RiderDataExport): string {
  return JSON.stringify(data, null, 2);
}

export async function shareExport(
  data: RiderDataExport,
  title: string,
  share: ShareFn = (content) => Share.share(content),
): Promise<ShareOutcome> {
  const result = await share({ title, message: exportToText(data) });
  return result.action === Share.dismissedAction ? "dismissed" : "shared";
}
