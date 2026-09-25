"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchRiderDocumentImage } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import type { RiderDocumentKind } from "@/lib/types/rider-admin";

export type DocumentImageState =
  | { phase: "hidden" }
  | { phase: "loading" }
  | { phase: "shown"; url: string }
  | { phase: "error"; message: string };

/**
 * One KYC photo, on demand (R4).
 *
 * **Nothing here runs until `show()` is called.** Every fetch is an audit
 * row on the server (`rider.document_view`) and the picture is somebody's
 * Aadhaar card, so opening a rider's page views no document and a "Show"
 * button is the only way in.
 *
 * The bytes come through the authenticated request path into a `Blob`, and
 * the `<img>` gets an object URL — never a link an admin could paste into
 * a chat. **The URL is revoked on hide and on unmount**, so a photo does
 * not outlive the panel that showed it.
 *
 * A `ticket` counter drops a late answer: pressing Hide while it loads, or
 * leaving the page, must not resurrect an image the admin closed.
 */
export function useDocumentImage(riderId: string, kind: RiderDocumentKind) {
  const [state, setState] = useState<DocumentImageState>({ phase: "hidden" });
  const objectUrl = useRef<string | null>(null);
  const ticket = useRef(0);

  const release = useCallback(() => {
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    ticket.current += 1;
    release();
    setState({ phase: "hidden" });
  }, [release]);

  const show = useCallback(async () => {
    ticket.current += 1;
    const mine = ticket.current;
    release();
    setState({ phase: "loading" });
    try {
      const blob = await fetchRiderDocumentImage(riderId, kind);
      if (mine !== ticket.current) return;
      const url = URL.createObjectURL(blob);
      objectUrl.current = url;
      setState({ phase: "shown", url });
    } catch (caught) {
      if (mine !== ticket.current) return;
      setState({
        phase: "error",
        message: apiErrorMessage(caught, "Couldn't load that photo. Try again."),
      });
    }
  }, [riderId, kind, release]);

  useEffect(() => {
    const counter = ticket;
    return () => {
      counter.current += 1;
      release();
    };
  }, [release]);

  return { state, show, hide };
}
