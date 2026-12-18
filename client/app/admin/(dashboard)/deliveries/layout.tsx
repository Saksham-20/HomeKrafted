import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { RIDER_ENABLED } from "@/lib/rider-flag";

/** Hidden until the rider fleet is switched on (`lib/rider-flag.ts`). */
export default function RiderGateLayout({ children }: { children: ReactNode }) {
  if (!RIDER_ENABLED) notFound();
  return children;
}
