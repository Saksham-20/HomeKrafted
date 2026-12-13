import { PlacementsClient } from "@/components/admin/PlacementsClient";

/**
 * `/admin/catalog/placements` (2026-12-13) — paid featured placements.
 * Admin-only: a HomeKrafter pays off the site, an admin records it here, and
 * the listing is featured until the paid period ends. Nothing is offered to
 * HomeKrafters yet (owner, 2026-12-13).
 */
export default function AdminPlacementsPage() {
  return <PlacementsClient />;
}
