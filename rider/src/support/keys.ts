/** React Query keys for the support screens — one place, so a write can invalidate exactly what it changed. */
export const TICKETS_KEY = ["support", "tickets"] as const;
export const ticketKey = (id: string) => ["support", "ticket", id] as const;
