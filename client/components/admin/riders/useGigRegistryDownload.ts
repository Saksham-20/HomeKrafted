"use client";

import { useCallback, useState } from "react";
import { downloadGigRegistryCsv } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { registryFilename } from "@/lib/admin-riders/gig-registry";
import { saveBlobAs } from "./save-blob";

/**
 * The gig-worker registry download (R4): fetch the CSV **with the auth
 * header** (a plain link would arrive without it and be refused), then save
 * it. Owns the busy flag, the refusal and the "saved as" line so the
 * screen only places them.
 */
export function useGigRegistryDownload() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAs, setSavedAs] = useState<string | null>(null);

  const download = useCallback(async (from: string, to: string) => {
    setBusy(true);
    setError(null);
    setSavedAs(null);
    try {
      const blob = await downloadGigRegistryCsv(from, to);
      const name = registryFilename(from, to);
      saveBlobAs(blob, name);
      setSavedAs(name);
    } catch (caught) {
      // The server's sentence — a sub-admin without the section reads which
      // one, and a bad range reads what to fix.
      setError(apiErrorMessage(caught, "Couldn't build that file. Nothing was downloaded — try again."));
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, savedAs, download };
}
