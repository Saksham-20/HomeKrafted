"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/portal/Field";
import { Notice } from "@/components/portal/Notice";
import { StatusPill } from "@/components/admin/StatusPill";
import { createDelivery, findVendorsByName, searchMarketplaceOrders } from "@/lib/api/admin-deliveries";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError } from "@/lib/api/http";
import {
  createRequest,
  kitchenCandidates,
  kitchenLabel,
  matchOrderReference,
  mayNeedKitchenChoice,
  normaliseOrderNumber,
  orderNumberProblem,
} from "@/lib/fleet/delivery-create";
import { existingDeliveryNote } from "@/lib/fleet/delivery-copy";
import { deliveryStatusLabel, deliveryStatusTone } from "@/lib/fleet/delivery-status";
import type { AdminDeliveryDetail, KitchenCandidate } from "@/lib/types/rider-fleet";
import styles from "./CreateDeliveryPanel.module.css";

/** The kitchens the server said it could not choose between — set only after it said so. */
interface Choice {
  orderNumber: string;
  kitchens: KitchenCandidate[];
}

export interface CreateDeliveryPanelProps {
  /** The queue re-reads itself once a delivery exists. */
  onCreated: () => void;
}

/**
 * "Create a delivery from an order" — manual despatch of one kitchen's parcel
 * (`POST /admin/deliveries`, scope **orders**, not the section's `riders`).
 *
 * **An operator types the number they have.** Since round 2 (contract S-5) the
 * route takes `{ orderNumber }`: the server finds the order, picks the kitchen
 * when the order has exactly one, and refuses an order that is not live —
 * cancelled, unpaid, delivered, returned — with a sentence. Round 1 had to
 * look the order up and hold that one rule itself; both went with the change.
 *
 * **Every refusal is shown as the server wrote it**, in the same place, because
 * the sentence is the whole of what says what to do next: "HK2042 is
 * cancelled, so there is nothing to deliver", "This address has no map pin".
 *
 * **The kitchen picker appears only when the server has said it needs one.**
 * An order with more than one kitchen is answered with a 400 that names them.
 * That sentence is shown verbatim and is *not parsed* (a rewording would
 * silently turn the picker off); instead a 400 to a request that named no
 * kitchen sends the screen to look the order's kitchens up — by the order
 * search and the public vendor list, the same two reads round 1 used — and the
 * picker is offered only if that finds several. It then sends `{ orderNumber,
 * vendorId }`. Two kitchens may share a name on purpose (M60), and the
 * location tells them apart.
 *
 * **It never says "created".** The route answers the *existing* delivery when
 * the parcel already has one that is still live, so the result names the
 * deliveries and their status and lets the status speak. A parcel whose
 * delivery has **ended** (delivered, failed, cancelled or returned) is not
 * answered with that one: it keeps a single delivery for good, so the route
 * refuses with a 409 sentence, shown in the error slot like any other.
 */
export function CreateDeliveryPanel({ onCreated }: CreateDeliveryPanelProps) {
  const [typed, setTyped] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Said beside the server's sentence when the kitchens could not be looked up,
  // so an operator is not left with a sentence and no way forward.
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [created, setCreated] = useState<AdminDeliveryDetail[] | null>(null);

  /** Finds the kitchens of the order the server called ambiguous, so one can be chosen. */
  async function offerKitchens(orderNumber: string) {
    try {
      const rows = await searchMarketplaceOrders(orderNumber);
      const match = matchOrderReference(rows, orderNumber);
      if (!match) return;
      const found = await Promise.all(match.sellerNames.map((name) => findVendorsByName(name)));
      const kitchens = kitchenCandidates(match.sellerNames, found.flat());
      // One kitchen (or none) means the refusal was about something else, and
      // its sentence is already on screen.
      if (kitchens.length >= 2) {
        setChoice({ orderNumber, kitchens });
        setVendorId("");
      }
    } catch {
      setLookupNote("We could not look this order’s kitchens up to offer a choice here. Try again in a moment.");
    }
  }

  async function submit(chosenVendorId?: string) {
    const problem = orderNumberProblem(typed);
    if (problem) {
      setError(problem);
      return;
    }
    const orderNumber = normaliseOrderNumber(typed);
    setCreating(true);
    setError(null);
    setLookupNote(null);
    setCreated(null);
    try {
      const jobs = await createDelivery(createRequest(orderNumber, chosenVendorId));
      setCreated(jobs);
      setChoice(null);
      setTyped("");
      setVendorId("");
      onCreated();
    } catch (caught) {
      // Verbatim: "HK2042 is cancelled, so there is nothing to deliver." and the
      // ambiguity sentence are the whole of what the operator needs.
      setError(apiErrorMessage(caught, "The delivery could not be created. Try again."));
      const status = caught instanceof ApiError ? caught.status : undefined;
      if (mayNeedKitchenChoice(status, Boolean(chosenVendorId))) await offerKitchens(orderNumber);
    } finally {
      setCreating(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(choice ? vendorId || undefined : undefined);
  }

  const choosing = choice !== null;

  return (
    <Card className={styles.panel}>
      <h2 className={styles.title}>Create a delivery from an order</h2>
      <p className={styles.lead}>
        Sends one kitchen’s parcel of an order to the queue by hand. It needs the Orders permission as well as Riders.
      </p>

      <form className={styles.findRow} onSubmit={handleSubmit}>
        <Field
          label="Order number"
          className={styles.findField}
          hint="The number on the order, like HK2042."
        >
          <Input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              // A different number is a different question: forget the kitchens of the last one.
              if (choice) setChoice(null);
              setVendorId("");
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder="HK2042"
          />
        </Field>
        {choosing ? null : (
          <Button type="submit" size="sm" className={styles.findButton} disabled={creating}>
            {creating ? "Creating…" : "Create delivery"}
          </Button>
        )}
      </form>

      {/* Persistent, so what happened is announced as well as drawn. */}
      <div aria-live="polite" className={styles.live}>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {lookupNote ? <Notice tone="warning">{lookupNote}</Notice> : null}

        {choice ? (
          <div className={styles.result}>
            <Field
              label="Which kitchen’s parcel?"
              className={styles.kitchenField}
              hint={`${choice.orderNumber} has parcels from more than one kitchen. A delivery carries one kitchen’s parcel, so choose it; create another for the rest.`}
            >
              <Select value={vendorId} onChange={(event) => setVendorId(event.target.value)}>
                <option value="">Choose the kitchen…</option>
                {choice.kitchens.map((kitchen) => (
                  <option key={kitchen.id} value={kitchen.id}>
                    {kitchenLabel(kitchen, choice.kitchens)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className={styles.actions}>
              <Button size="sm" disabled={creating || vendorId === ""} onClick={handleSubmit}>
                {creating ? "Creating…" : "Create delivery"}
              </Button>
            </div>
          </div>
        ) : null}

        {created ? (
          <Notice tone="success" title="This parcel is on the queue">
            <ul className={styles.created}>
              {created.map((job) => (
                <li key={job.id}>
                  <Link href={`/admin/deliveries/${job.id}`} className={styles.createdLink}>
                    {job.jobNumber}
                  </Link>{" "}
                  <StatusPill
                    status={job.status}
                    label={deliveryStatusLabel(job.status)}
                    tone={deliveryStatusTone(job.status)}
                  />
                </li>
              ))}
            </ul>
            <p>{existingDeliveryNote()}</p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}
