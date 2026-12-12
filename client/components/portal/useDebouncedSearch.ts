"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A search box's text, and the settled value a request is made with.
 *
 * `onSettle` runs in the same tick the settled value changes — a list
 * passes `() => setPage(1)` so a new term restarts at page one in one
 * render. Resetting the page from a separate effect would fetch twice,
 * once with the new term on the old page, which is an empty screen that
 * reads as "nothing matches".
 */
export function useDebouncedSearch(onSettle?: () => void, delay = 300) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const settle = useRef(onSettle);
  const settled = useRef("");
  useEffect(() => {
    settle.current = onSettle;
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = query.trim();
      // A trailing space is not a new search — keep the page.
      if (next === settled.current) return;
      settled.current = next;
      setDebouncedQuery(next);
      settle.current?.();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [query, delay]);

  return { query, setQuery, debouncedQuery };
}
