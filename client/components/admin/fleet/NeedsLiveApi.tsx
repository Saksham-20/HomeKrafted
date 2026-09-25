import { Notice } from "@/components/portal/Notice";

/**
 * What a rider-fleet screen says in mock mode (`NEXT_PUBLIC_USE_MOCK=true`).
 *
 * The mock catalogue has no riders, zones or deliveries, and this screen
 * would rather say so than show an empty queue that reads as "nothing is
 * wrong" — or, worse, a made-up rider an operator could act on.
 */
export function NeedsLiveApi({ what }: { what: string }) {
  return (
    <Notice tone="info" title="This screen needs the live API">
      {what} live on the server, and the offline mock data has none of them. Switch off
      NEXT_PUBLIC_USE_MOCK to use this screen.
    </Notice>
  );
}
