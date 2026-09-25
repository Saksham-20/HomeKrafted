import { StatusPill } from "../StatusPill";
import { RIDER_STATUS_LABEL, RIDER_STATUS_TONE } from "@/lib/admin-riders/riders-queue";
import type { RiderStatus } from "@/lib/types/rider-admin";

/**
 * One rider status, in words and a tone. The label is always the word —
 * colour is never the only signal — and the words come from
 * `lib/admin-riders`, so the queue row and the detail header cannot
 * disagree about what `under_review` is called.
 */
export function RiderStatusPill({ status }: { status: RiderStatus }) {
  return (
    <StatusPill status={status} label={RIDER_STATUS_LABEL[status]} tone={RIDER_STATUS_TONE[status]} />
  );
}
