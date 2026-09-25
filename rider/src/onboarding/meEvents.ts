/**
 * "`GET /rider/me` is stale now." `useRiderMe` is a per-screen fetch, and
 * the Tabs keep Home, Account and the rest mounted underneath whatever is
 * pushed over them — so when the Your-data screen files (or cancels) a
 * deletion request, and the server forces the rider offline, Home would
 * go on showing "You're online" until something remounted it.
 *
 * A mutation that changes what `/rider/me` says calls `notifyRiderMeChanged`;
 * every mounted `useRiderMe` re-reads. No cache, no store — one function
 * and a set of listeners, because a shared cache would also have to answer
 * which screen owns `isOnline`, and that is `useDuty`'s business.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function subscribeRiderMeChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyRiderMeChanged(): void {
  for (const listener of [...listeners]) listener();
}
