/**
 * The rider side of `/support/tickets` (docs/RIDER-APP.md R4). The
 * routes are the shopper app's own, owner-scoped — the server resolves
 * whose tickets these are from the token, never from anything sent here —
 * and R4 lets a rider through them and adds one optional `category`.
 *
 * Every write here rejects on refusal: a ticket that "sent" and did not
 * is a rider waiting on a reply that is never coming (CLAUDE.md M36).
 */
import { http } from "./http";
import type { CreateSupportTicketRequest, SupportTicket } from "./types";

/** Newest first, messages included — the list screen shows the last message as a preview. */
export function listTickets(): Promise<SupportTicket[]> {
  return http.get<SupportTicket[]>("/support/tickets");
}

export function getTicket(id: string): Promise<SupportTicket> {
  return http.get<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}`);
}

export function createTicket(body: CreateSupportTicketRequest): Promise<SupportTicket> {
  return http.post<SupportTicket>("/support/tickets", body);
}

/** Answers the whole ticket, thread included, so the screen can replace its copy rather than stitch one message on. */
export function addTicketMessage(id: string, body: string): Promise<SupportTicket> {
  return http.post<SupportTicket>(`/support/tickets/${encodeURIComponent(id)}/messages`, { body });
}
