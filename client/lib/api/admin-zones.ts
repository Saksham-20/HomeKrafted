import type {
  AdminZone,
  AdminZoneInput,
  AdminZonePatch,
  ZoneCoverage,
  ZoneGrid,
} from "@/lib/types/rider-fleet";
import { ApiError, http, isMockMode } from "./http";

/**
 * Delivery zones (R4 web, cells since R7) — `GET/POST/PATCH /admin/riders/zones`,
 * `GET /admin/riders/zones/grid`, `GET /admin/riders/zones/coverage` and
 * `PUT /admin/riders/zones/:id/cells`.
 *
 * **Mock mode has no zones and this file does not invent any.** The mock
 * catalogue knows nothing about riders, and a fabricated zone would be
 * something an operator could "edit" that no server holds. A read answers
 * empty (no zones, no cells, a coverage of zeros) and every write is refused
 * with a 501 that says why — the screen checks `isMockMode()` first and tells
 * the person it needs the live API, so neither branch is normally reached.
 *
 * **Every write here rejects with the server's own sentence** (the M36 rule,
 * pinned by `silent-failure.spec.ts`): a duplicate name ("A zone named … already
 * exists"), a centre outside the service area, and — for the cells — the 409
 * "Some of those cells already belong to …" whose zone names are the only thing
 * saying what to take out of which zone first.
 */

const MOCK_MESSAGE = "Zones need the live API. The mock data has no riders, zones or deliveries.";

function mockUnsupported(): never {
  throw new ApiError(501, "MOCK_UNSUPPORTED", MOCK_MESSAGE);
}

export async function listZones(): Promise<AdminZone[]> {
  if (isMockMode()) return [];
  return http.get<AdminZone[]>("/admin/riders/zones");
}

/**
 * The cells the editor draws: the tricity's candidate cells plus every held
 * cell, each with the outline the server computed and whichever zone holds it.
 */
export async function getZoneGrid(): Promise<ZoneGrid> {
  if (isMockMode()) return { cells: [] };
  return http.get<ZoneGrid>("/admin/riders/zones/grid");
}

/**
 * Whether cells or circles decide who is offered work, how many cells open zones
 * hold, which kitchens no open zone covers, and how many open deliveries have no
 * zone. In mock mode: zeros, and `cellsDecide: false` — the screen never calls
 * this there.
 */
export async function getZoneCoverage(): Promise<ZoneCoverage> {
  if (isMockMode()) {
    return {
      cellsDecide: false,
      activeZones: 0,
      cellsHeld: 0,
      kitchensOutside: [],
      kitchensOutsideTotal: 0,
      unzonedOpenJobs: 0,
    };
  }
  return http.get<ZoneCoverage>("/admin/riders/zones/coverage");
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

/**
 * Replace a zone's whole cell set. **The array is the answer** — a cell not in
 * it is taken out — so the caller sends everything it means the zone to hold,
 * not a change. All-or-nothing on the server; a 409 names the zone(s) that hold
 * a requested cell and nothing has changed.
 */
export async function setZoneCells(id: string, cells: readonly string[]): Promise<AdminZone> {
  if (isMockMode()) return mockUnsupported();
  return http.put<AdminZone>(`/admin/riders/zones/${encodeURIComponent(id)}/cells`, { cells });
}
