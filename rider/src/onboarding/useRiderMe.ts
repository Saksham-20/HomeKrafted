/**
 * `GET /rider/me`, with the shape every screen in this codebase's
 * doctrine owes a data fetch: `loading` while it's in flight, `data` once
 * it lands, and — separately from "no data yet" — `error` when the read
 * failed outright. **A failed read renders a `Notice` with Try again,
 * never the empty state** (CLAUDE.md, the portal-kit and consumer-screen
 * rule alike): a `.then()` with no rejection handler is how a screen ends
 * up waiting forever or rendering "nothing here" over real data.
 *
 * `reload()` bumps a token rather than being called directly inside the
 * effect, so a retry after a failure re-runs the same fetch rather than
 * needing a second code path. `loading` is DERIVED — the last-settled
 * result carries the token it answers, and `loading` is just "that token
 * isn't the current one" — rather than a separate piece of state reset
 * with a synchronous `setState` at the top of the effect, which is both
 * an extra render and the exact shape `react-hooks/set-state-in-effect`
 * flags.
 */
import { useCallback, useEffect, useState } from "react";

import { getMe } from "@/api/rider";
import type { RiderMe } from "@/api/types";

export interface UseRiderMeResult {
  data: RiderMe | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

interface Settled {
  /** The `reloadToken` this result answers. `-1` means "nothing has settled yet". */
  token: number;
  data: RiderMe | null;
  error: string | null;
}

const UNSETTLED: Settled = { token: -1, data: null, error: null };

export function useRiderMe(): UseRiderMeResult {
  const [reloadToken, setReloadToken] = useState(0);
  const [settled, setSettled] = useState<Settled>(UNSETTLED);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((me) => {
        if (!cancelled) setSettled({ token: reloadToken, data: me, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSettled({
            token: reloadToken,
            data: null,
            error: err instanceof Error ? err.message : "We couldn't load your application.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const loading = settled.token !== reloadToken;
  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  return { data: settled.data, loading, error: loading ? null : settled.error, reload };
}
