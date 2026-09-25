/**
 * "Which job is this ping for, if any?" — `LocationPingDto.jobId`
 * (confirmed, `server/src/rider/dto/record-location.dto.ts`): "present
 * while the rider is on a job, absent between jobs." The background
 * location task (`./task.ts`) has no view into React state, so this is
 * the one small piece of cross-cutting mutable state in the location
 * stack — set by `app/(app)/job/[id].tsx` for as long as a job is being
 * worked, cleared the moment that screen unmounts.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "hkr_current_job_id_v1";

export async function setCurrentJobId(jobId: string | null): Promise<void> {
  try {
    if (jobId) await AsyncStorage.setItem(STORAGE_KEY, jobId);
    else await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Best-effort — a ping missing `jobId` is still a useful ping; this
    // is dispatch/tracking context, not something the rider ever sees.
  }
}

export async function getCurrentJobId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
