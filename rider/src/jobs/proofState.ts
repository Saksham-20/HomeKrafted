/**
 * "Has this job's pickup/drop/failed-attempt photo already been taken?" —
 * tracked locally, because `GET /rider/jobs/active`
 * (`mapActiveJobForRider`, R2) does not return a `proofs` list at all
 * (see the block comment in `src/api/types.ts`). `app/(app)/job/[id].tsx`
 * seeds its `JobProgress` (`src/jobs/steps.ts`) from this rather than from
 * the server response.
 *
 * AsyncStorage, not just component state, so a rider who photographs the
 * parcel and then has the app killed before tapping "Confirm picked up"
 * (an incoming call, the OS reclaiming memory) doesn't have to retake a
 * photo that already uploaded successfully. Keyed by job id — cleared once
 * a stage is behind the rider for good, so this doesn't grow across a
 * whole career of deliveries.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { DeliveryProofStage } from "@/api/types";
import { reportError } from "@/platform/reporter";

const KEY_PREFIX = "hkr_job_proof_v1_";

function keyFor(jobId: string, stage: DeliveryProofStage): string {
  return `${KEY_PREFIX}${jobId}_${stage}`;
}

export async function markProofTaken(jobId: string, stage: DeliveryProofStage): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(jobId, stage), "1");
  } catch (err) {
    // A local convenience flag — losing the write just means a rider
    // might be asked to retake a photo that already uploaded. Not worth
    // surfacing as an error on top of a proof upload that itself
    // succeeded.
    reportError(err, { where: "jobs.proofState.mark" });
  }
}

export async function hasProofTaken(jobId: string, stage: DeliveryProofStage): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(keyFor(jobId, stage))) === "1";
  } catch {
    return false;
  }
}

/** Called once a job leaves the state a stage's flag was for (e.g. after `picked-up` succeeds, or the job reaches a terminal status) — the flag has done its job and would otherwise linger forever. */
export async function clearProofState(jobId: string, stages: DeliveryProofStage[]): Promise<void> {
  try {
    await Promise.all(stages.map((stage) => AsyncStorage.removeItem(keyFor(jobId, stage))));
  } catch {
    // Best-effort cleanup; a leftover key is harmless.
  }
}
