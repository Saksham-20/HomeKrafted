"use client";

import { useState } from "react";
import { createOperationKeys, type OperationKeys } from "@/lib/admin-rider-money/operation-keys";

/**
 * The idempotency keys for one screen's money writes — held for the life of
 * the screen, so a retried request carries the key it carried the first
 * time. The hook only owns *where* they live (state, so it survives
 * re-renders and is created once) and *how* they are minted
 * (`crypto.randomUUID`, called lazily on first use, never during render).
 */
export function useOperationKeys(): OperationKeys {
  const [keys] = useState(() => createOperationKeys(() => crypto.randomUUID()));
  return keys;
}
