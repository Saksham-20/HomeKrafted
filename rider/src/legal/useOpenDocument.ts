/**
 * Open a legal document in the browser, and remember when that failed so
 * the screen can show the address instead (`LegalUrlFallback`). A link
 * that does nothing on a phone with no browser is the worst kind of
 * consent screen: the rider is asked to agree to something they were never
 * able to read.
 */
import { useCallback, useState } from "react";

import { openDocument } from "@/platform/links";

export function useOpenDocument(): { open: (url: string) => Promise<void>; failedUrl: string | null } {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const open = useCallback(async (url: string) => {
    const opened = await openDocument(url);
    setFailedUrl(opened ? null : url);
  }, []);
  return { open, failedUrl };
}
