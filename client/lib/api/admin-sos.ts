import { ApiError, http, isMockMode } from "./http";
import type { AdminSos, AdminSosPage, SosFilter } from "@/lib/types/rider-admin";

/**
 * The SOS queue (R4) — `/admin/sos`, `riders` scope.
 *
 * A read in mock mode answers an empty queue with zero counts; there are no
 * fixtures because an SOS alert is a real person in trouble. Both writes
 * throw `501 MOCK_UNSUPPORTED` there and rethrow every server refusal
 * otherwise (M36): "Somebody else already resolved this" is the sentence an
 * operator needs when two of them press the same button.
 */

function mockUnsupported(): ApiError {
  return new ApiError(
    501,
    "MOCK_UNSUPPORTED",
    "This needs the live API. SOS alerts exist only on a real server.",
  );
}

export interface ListAdminSosParams {
  status?: SosFilter;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}

/** Open first, then newest. `summary` is counted from rows and ignores the filter. */
export async function listAdminSos(params: ListAdminSosParams = {}): Promise<AdminSosPage> {
  if (isMockMode()) {
    return {
      items: [],
      total: 0,
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 25,
      summary: { open: 0, acknowledged: 0, resolved: 0 },
    };
  }
  return http.get<AdminSosPage>("/admin/sos", {
    query: { status: params.status, page: params.page, pageSize: params.pageSize },
    signal: params.signal,
  });
}

/** `open → acknowledged`. 409 with a sentence when somebody already moved it. */
export async function acknowledgeAdminSos(id: string): Promise<AdminSos> {
  if (isMockMode()) throw mockUnsupported();
  return http.post<AdminSos>(`/admin/sos/${encodeURIComponent(id)}/acknowledge`, {});
}

/** `open | acknowledged → resolved`, with a note (1–1000 characters). 409 if already resolved. */
export async function resolveAdminSos(id: string, note: string): Promise<AdminSos> {
  if (isMockMode()) throw mockUnsupported();
  return http.post<AdminSos>(`/admin/sos/${encodeURIComponent(id)}/resolve`, { note });
}
