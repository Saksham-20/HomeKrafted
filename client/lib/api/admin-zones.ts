import type { AdminZone, AdminZoneInput, AdminZonePatch } from "@/lib/types/rider-fleet";
import { ApiError, http, isMockMode } from "./http";

/**
 * Delivery zones (R4 web) — `GET/POST/PATCH /admin/riders/zones`.
 *
 * **Mock mode has no zones and this file does not invent any.** The mock
 * catalogue knows nothing about riders, and a fabricated zone would be
 * something an operator could "edit" that no server holds. A read answers
 * an empty list, and every write is refused with a 501 that says why — the
 * screen checks `isMockMode()` first and tells the person it needs the live
 * API, so neither branch is normally reached.
 *
 * **Every write here rejects with the server's own sentence** (the M36 rule,
 * pinned by `silent-failure.spec.ts`): a duplicate name ("A zone named … already
 * exists") and a centre outside the service area are 409/400s whose message
 * is the only thing saying what to change.
 */

const MOCK_MESSAGE = "Zones need the live API. The mock data has no riders, zones or deliveries.";

function mockUnsupported(): never {
  throw new ApiError(501, "MOCK_UNSUPPORTED", MOCK_MESSAGE);
}

export async function listZones(): Promise<AdminZone[]> {
  if (isMockMode()) return [];
  return http.get<AdminZone[]>("/admin/riders/zones");
}

export async function createZone(input: AdminZoneInput): Promise<AdminZone> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminZone>("/admin/riders/zones", input);
}

/** Also how a zone is closed and reopened: `{ isActive }`. There is no delete — riders and jobs may already point at it. */
export async function updateZone(id: string, patch: AdminZonePatch): Promise<AdminZone> {
  if (isMockMode()) return mockUnsupported();
  return http.patch<AdminZone>(`/admin/riders/zones/${encodeURIComponent(id)}`, patch);
}
