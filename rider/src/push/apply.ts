/**
 * Doing what `handlers.ts` decided — refetch, navigate — with the two things it
 * needs handed in, so this file imports neither Expo nor a router and a spec can
 * pass fakes: a query client (`invalidateQueries` only) and a `navigate`.
 *
 * `invalidateQueries` refetches the queries that are *on screen*. That is the
 * point: an offer push refreshes the offer query only while Home is polling it
 * (an online rider holding no job — the only rider offered anything), and a job
 * push refreshes Home's active-job card and the job screen if either is mounted.
 * Nothing is fetched for a screen nobody is looking at, and polling (D7) is what
 * catches everything else.
 *
 * Nothing here throws: a payload it does not understand is a `false`, and a
 * refetch that fails is the query's own error state, shown by the screen that
 * owns it — not this file's to swallow or to raise.
 */
import type { QueryClient } from "@tanstack/react-query";

import { ACTIVE_JOB_QUERY_KEY } from "@/jobs/queryKey";
import { OFFER_QUERY_KEY } from "@/offers/useOfferPolling";

import { effectsFor, parsePushData, tapHrefFor, type PushEffects } from "./handlers";

export interface PushTargets {
  queryClient: Pick<QueryClient, "invalidateQueries">;
}

export interface TapTargets extends PushTargets {
  navigate: (href: string) => void;
}

export function applyEffects(effects: PushEffects, { queryClient }: PushTargets): void {
  if (effects.refetchOffer) void queryClient.invalidateQueries({ queryKey: OFFER_QUERY_KEY });
  if (effects.refetchActiveJob) void queryClient.invalidateQueries({ queryKey: ACTIVE_JOB_QUERY_KEY });
}

/** A notification arrived while the app was open. Returns whether the payload was one the app understands. */
export function handleNotificationReceived(data: unknown, targets: PushTargets): boolean {
  const action = parsePushData(data);
  applyEffects(effectsFor(action), targets);
  return action !== null;
}

/**
 * The rider tapped a notification. It refreshes as well as navigates: the
 * notification may be minutes old, and what it opens should already be asking
 * the server rather than showing what the last poll saw.
 */
export function handleNotificationTap(data: unknown, targets: TapTargets): boolean {
  const action = parsePushData(data);
  if (!action) return false;
  applyEffects(effectsFor(action), targets);
  const href = tapHrefFor(action);
  if (href) targets.navigate(href);
  return true;
}
