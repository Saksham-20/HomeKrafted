"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { CalendarClock, Zap } from "lucide-react";
import { SlotPicker } from "@/components/ui/SlotPicker";
import { DELIVERY_SLOTS, EXPRESS_CUTOFF_HOUR_IST } from "@/lib/delivery-slots";
import { formatCurrency } from "@/lib/format";
import styles from "./DeliveryTimeFields.module.css";

export interface DeliveryTimeFieldsProps {
  /** ₹ from `/settings/public`; 0 = express not offered, and the choice is not drawn. */
  expressFee: number;
  /** Before the 5 PM IST cutoff on the buyer's clock — read after mount, never during SSR. */
  expressAvailable: boolean;
  express: boolean;
  onExpressChange: (express: boolean) => void;
  slotId: string;
  onSlotChange: (slotId: string) => void;
  /** The day row for this shipment — the caller owns which date is chosen. */
  datePicker: ReactNode;
  /** Set when Place order found no slot: the row says so beside itself. */
  slotMissing?: boolean;
}

const SLOT_OPTIONS = DELIVERY_SLOTS.map((slot) => ({ id: slot.id, primary: slot.label }));

/**
 * When a scheduled-delivery basket arrives (2026-11-29) — cakes, flowers,
 * gift combos: a day, a time slot, or same-day express.
 *
 * Express is a choice of its own rather than a fifth slot, because it costs
 * money and changes the day: picking it hides the date and slot rows rather
 * than leaving a chosen date on screen that the order will not use. Past
 * the cutoff it stays visible and disabled with the reason, so a buyer who
 * came for it learns why it is gone (the closed-destination rule).
 *
 * No slot is pre-selected. A wrong default on a birthday cake is a cake at
 * the wrong hour; the order waits for the buyer to say.
 */
export function DeliveryTimeFields({
  expressFee,
  expressAvailable,
  express,
  onExpressChange,
  slotId,
  onSlotChange,
  datePicker,
  slotMissing,
}: DeliveryTimeFieldsProps) {
  const cutoff = `${EXPRESS_CUTOFF_HOUR_IST - 12} PM`;
  return (
    <div className={styles.root}>
      {expressFee > 0 && (
        <div className={styles.speed} role="radiogroup" aria-label="Delivery speed">
          <label className={clsx(styles.choice, !express && styles.choiceOn)}>
            <input
              type="radio"
              name="delivery-speed"
              className="hk-sr-only"
              checked={!express}
              onChange={() => onExpressChange(false)}
            />
            <CalendarClock size={18} strokeWidth={1.7} aria-hidden="true" />
            <span className={styles.choiceBody}>
              <span className={styles.choiceTitle}>Pick a day &amp; time</span>
              <span className={styles.choiceHint}>Tomorrow to a week ahead · no extra charge</span>
            </span>
          </label>
          <label className={clsx(styles.choice, express && styles.choiceOn, !expressAvailable && styles.choiceClosed)}>
            <input
              type="radio"
              name="delivery-speed"
              className="hk-sr-only"
              checked={express}
              disabled={!expressAvailable}
              onChange={() => onExpressChange(true)}
            />
            <Zap size={18} strokeWidth={1.7} aria-hidden="true" />
            <span className={styles.choiceBody}>
              <span className={styles.choiceTitle}>Express — today by 9 PM</span>
              <span className={styles.choiceHint}>
                +{formatCurrency(expressFee)} ·{" "}
                {expressAvailable ? `order by ${cutoff}` : `closed for today — express orders by ${cutoff}`}
              </span>
            </span>
          </label>
        </div>
      )}

      {!express && (
        <>
          {datePicker}
          <div className={styles.slotRow}>
            <span className={styles.slotLabel} id="delivery-slot-label">
              Time slot
            </span>
            {slotMissing && (
              <span className={styles.slotError} role="alert">
                Choose a time for the delivery
              </span>
            )}
          </div>
          <SlotPicker
            variant="slot"
            columns={2}
            options={SLOT_OPTIONS}
            value={slotId}
            onChange={onSlotChange}
            ariaLabel="Time slot"
            className={styles.slots}
          />
        </>
      )}
    </div>
  );
}
