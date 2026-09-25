import { DeliveryJobStatus, OrderStatus } from '@prisma/client';

/**
 * The two questions "may a rider be sent for this parcel?" turns on, kept in
 * one place so the admin door (`AdminDeliveriesService.create`) and the
 * service that mints the job (`DeliveryJobsService.createForOrder`, which the
 * automatic W1 hook will call too) cannot answer them differently.
 *
 * Pure: no clock, no database.
 */

/**
 * An order a rider may still be sent to: paid, and not yet finished one way
 * or another. `shipped` is in it on purpose — a kitchen that taps through
 * its own statuses too quickly must not lock an operator out of sending a
 * rider — and `cancelled` covers an abandoned order (`abandonedAt` is
 * always written beside it).
 */
export const DISPATCHABLE_ORDER_STATUSES: OrderStatus[] = ['placed', 'confirmed', 'packed', 'shipped'];

const NOT_DISPATCHABLE_REASON: Partial<Record<OrderStatus, string>> = {
  pending_payment: 'has not been paid yet, so there is nothing to deliver',
  cancelled: 'was cancelled',
  delivered: 'has already been delivered',
  returned: 'was returned',
};

export function isDispatchableOrder(status: OrderStatus): boolean {
  return DISPATCHABLE_ORDER_STATUSES.includes(status);
}

/** The refusal for an order that is not dispatchable — says which state it is in and which ones are. */
export function notDispatchableSentence(orderNumber: string, status: OrderStatus): string {
  return (
    `Order ${orderNumber} ${NOT_DISPATCHABLE_REASON[status] ?? `is "${status}"`}, so it cannot be sent with a rider. ` +
    `Only an order that is placed, confirmed, packed or shipped can be.`
  );
}

/**
 * A job that has finished one way or another. A parcel (one order, one
 * kitchen, one address) keeps a **single** `DeliveryJob` for good — the
 * `@@unique` key — so once it is here nothing can send a second rider for the
 * same parcel, and `createForOrder` must say so instead of handing the dead
 * job back as though a new one had been made.
 */
export const ENDED_JOB_STATUSES: DeliveryJobStatus[] = ['delivered', 'failed', 'cancelled', 'returned'];

export function isEndedJob(status: DeliveryJobStatus): boolean {
  return ENDED_JOB_STATUSES.includes(status);
}

export function endedJobSentence(jobNumber: string, status: DeliveryJobStatus): string {
  if (status === 'delivered') {
    return `Delivery ${jobNumber} for this parcel has already been delivered, so there is nothing to send. Nothing was created.`;
  }
  return (
    `Delivery ${jobNumber} for this parcel already ended as "${status}", and a parcel keeps a single delivery job, ` +
    `so a rider cannot be sent for it again from here. Nothing was created.`
  );
}
