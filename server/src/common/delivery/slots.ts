import { BadRequestException } from '@nestjs/common';

/**
 * Delivery slots for a scheduled-delivery basket (2026-11-29): cakes,
 * flowers, gift combos — a listing on a shelf an admin has marked
 * `Category.scheduledDelivery`.
 *
 * **Mirrored in `client/lib/delivery-slots.ts`; keep the two in step** (the
 * `geo.ts` rule): the picker offers what this file accepts, and a slot id
 * only one side knows is a checkout that refuses for no visible reason.
 *
 * Every rule takes `now`. The box runs `Etc/UTC` and its buyers are in
 * India, so "today" is IST's — fixed UTC+5:30, India has no DST.
 */
export const DELIVERY_SLOTS = [
  { id: 'morning', label: '9 AM – 12 PM' },
  { id: 'afternoon', label: '12 PM – 3 PM' },
  { id: 'evening', label: '3 PM – 6 PM' },
  { id: 'night', label: '6 PM – 9 PM' },
] as const;

export type DeliverySlotId = (typeof DELIVERY_SLOTS)[number]['id'];

/** The slot an express order's shipments carry. Not pickable — `express: true` sets it. */
export const EXPRESS_SLOT = 'express';

/** Express is same-day, so it closes this IST hour: a maker needs the evening to bake and carry it. */
export const EXPRESS_CUTOFF_HOUR_IST = 17;

/** How far ahead a scheduled date may be: a week covers "the birthday is next Saturday". */
export const SCHEDULED_HORIZON_DAYS = 7;

const IST_OFFSET_MINUTES = 330;

export function isDeliverySlotId(value: string): value is DeliverySlotId {
  return DELIVERY_SLOTS.some((slot) => slot.id === value);
}

/** `YYYY-MM-DD` of `now` in IST, `plusDays` later. */
export function istDateString(now: Date, plusDays = 0): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000);
  ist.setUTCDate(ist.getUTCDate() + plusDays);
  return ist.toISOString().slice(0, 10);
}

/** Whether express can still be bought today. */
export function expressOpen(now: Date): boolean {
  const istHour = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000).getUTCHours();
  return istHour < EXPRESS_CUTOFF_HOUR_IST;
}

/**
 * A scheduled date must be tomorrow (IST) up to the horizon. Today is
 * express's — a standard slot "this afternoon" is a promise made with no
 * notice to the maker. Takes the date part of an ISO string, so
 * `2026-12-05` and `2026-12-05T00:00:00.000Z` both read as the 5th.
 */
export function assertScheduledDate(deliveryDate: string | undefined, now: Date): string {
  const day = deliveryDate?.slice(0, 10);
  if (!day) throw new BadRequestException('Choose a delivery date for this order');
  const first = istDateString(now, 1);
  const last = istDateString(now, SCHEDULED_HORIZON_DAYS);
  if (day < first || day > last) {
    throw new BadRequestException(
      'That delivery date is no longer available — choose a date from tomorrow to a week ahead',
    );
  }
  return day;
}

export interface ShipmentAsk {
  addressId: string;
  deliveryDate?: string;
  deliverySlot?: string;
}

export interface DeliveryPlan {
  express: boolean;
  /** ₹ added to the order's delivery fee — 0 unless `express`. */
  expressFee: number;
  byAddress: Map<string, { deliveryDate?: string; deliverySlot?: string }>;
}

/**
 * What the order records about when it arrives, and the express fee it
 * owes. Refuses rather than ignores: a slot asked for on a basket that has
 * none to offer is a client out of step, and dropping it silently would
 * place an order the buyer thinks is timed.
 *
 * A scheduled basket sent with **no** slot is accepted as it always was —
 * an installed native build predates the picker and must keep checking out.
 */
export function planDelivery(input: {
  /** Some line is on a scheduled-delivery shelf (`ResolvedLine.scheduledDelivery`). */
  scheduled: boolean;
  /** ISB hand-delivery: we carry it, on our day, not a slot. */
  campus: boolean;
  express: boolean;
  shipments: ShipmentAsk[];
  addressIds: string[];
  expressFee: number;
  now: Date;
}): DeliveryPlan {
  const byAddress = new Map<string, { deliveryDate?: string; deliverySlot?: string }>();
  const asked = new Map(input.shipments.map((s) => [s.addressId, s]));
  const wantsSlot = input.express || input.shipments.some((s) => s.deliverySlot);

  if (wantsSlot && (!input.scheduled || input.campus)) {
    throw new BadRequestException(
      input.campus
        ? 'Campus orders are handed over on our round, so they take no delivery slot'
        : 'Delivery slots are offered only on cakes, flowers and gift combos',
    );
  }

  if (input.express) {
    if (input.expressFee <= 0) throw new BadRequestException("Express delivery isn't offered right now");
    if (!expressOpen(input.now)) {
      throw new BadRequestException(
        `Express delivery closes at ${EXPRESS_CUTOFF_HOUR_IST - 12} PM — choose a date and time slot instead`,
      );
    }
    const today = istDateString(input.now);
    for (const addressId of input.addressIds) byAddress.set(addressId, { deliveryDate: today, deliverySlot: EXPRESS_SLOT });
    // One fee per order, however many addresses: express is one maker's
    // run, and a multi-address gift order is rare enough to price flat.
    return { express: true, expressFee: input.expressFee, byAddress };
  }

  for (const addressId of input.addressIds) {
    const ask = asked.get(addressId);
    if (ask?.deliverySlot) {
      if (!isDeliverySlotId(ask.deliverySlot)) throw new BadRequestException('Unknown delivery slot');
      byAddress.set(addressId, {
        deliveryDate: assertScheduledDate(ask.deliveryDate, input.now),
        deliverySlot: ask.deliverySlot,
      });
    } else {
      byAddress.set(addressId, { deliveryDate: ask?.deliveryDate });
    }
  }
  return { express: false, expressFee: 0, byAddress };
}
