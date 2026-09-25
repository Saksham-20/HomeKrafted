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
 *
 * **`refresh()` is the quiet twin of `reload()`** — the same read, but it
 * never sets `loading` and a failure of it is never an answer. A screen
 * that shows a spinner while `loading` (Home does, and re-mounts its
 * content when it clears) cannot use `reload` on a timer: it would flash
 * the spinner and rebuild the screen under the rider's thumb — losing an
 * offer's countdown — once a minute. A refresh that succeeds replaces
 * `data` in place; one that fails leaves the last answer standing, because
 * a dropped connection at the 60-second mark says nothing about the rider
 * (the CLAUDE.md rule: a failed request is never an answer).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { getMe } from "@/api/rider";
import type { RiderMe } from "@/api/types";

import { subscribeRiderMeChanged } from "./meEvents";

export interface UseRiderMeResult {
  data: RiderMe | null;
  loading: boolean;
  error: string | null;
  /** Read again and show the spinner while it is in flight — a rider pressed Try again, or something they did changed the answer. */
  reload: () => void;
  /** Read again without a spinner and without ever turning a failure into an error screen — the timer's and the foreground's way of asking. */
  refresh: () => void;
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
  const [refreshToken, setRefreshToken] = useState(0);
  const [settled, setSettled] = useState<Settled>(UNSETTLED);
  // Whether the read that is about to run was asked for quietly. Written by
  // `reload`/`refresh` just before they bump their token, read by the effect
  // those bumps schedule: the most recent asker decides.
  const quiet = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const isQuiet = quiet.current;
    getMe()
      .then((me) => {
        if (!cancelled) setSettled({ token: reloadToken, data: me, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A quiet read that fails keeps the last answer: `token` still
        // catches up so nothing is left "loading", but `data` is not wiped.
        setSettled((previous) =>
          isQuiet && previous.data
            ? { ...previous, token: reloadToken }
            : {
                token: reloadToken,
                data: null,
                error: err instanceof Error ? err.message : "We couldn't load your application.",
              },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken, refreshToken]);

  const loading = settled.token !== reloadToken;
  const reload = useCallback(() => {
    quiet.current = false;
    setReloadToken((n) => n + 1);
  }, []);
  const refresh = useCallback(() => {
    quiet.current = true;
    setRefreshToken((n) => n + 1);
  }, []);

  // A mutation elsewhere (a deletion request, R4) says this read is stale.
  // `data` keeps the previous answer while the re-read is in flight, so a
  // screen that renders from `data` alone does not flash.
  useEffect(() => subscribeRiderMeChanged(reload), [reload]);

  return { data: settled.data, loading, error: loading ? null : settled.error, reload, refresh };
}
