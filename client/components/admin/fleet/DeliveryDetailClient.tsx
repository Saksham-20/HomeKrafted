"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { NotFoundCard } from "@/components/feedback/NotFoundCard";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { PortalPageHeader } from "@/components/portal/PortalPageHeader";
import { StatusPill } from "@/components/admin/StatusPill";
import { cancelDelivery, getDelivery } from "@/lib/api/admin-deliveries";
import { apiErrorMessage } from "@/lib/api/errors";
import { isMockMode } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/AuthContext";
import { formatAge } from "@/lib/fleet/delivery-age";
import { cancelSentence, formatRupees, payLine } from "@/lib/fleet/delivery-copy";
import { vehicleLabel } from "@/lib/fleet/delivery-reassign";
import { NO_ZONE_COVERS_PICKUP_DETAIL } from "@/lib/fleet/zone-cell-copy";
import {
  deliveryActionsFor,
  deliveryStatusLabel,
  deliveryStatusTone,
  isCodeLocked,
} from "@/lib/fleet/delivery-status";
import { buildTimeline, proofLabel, splitAtName, type TimelineEvent } from "@/lib/fleet/delivery-timeline";
import { formatDate } from "@/lib/format";
import type { AdminDeliveryDetail } from "@/lib/types/rider-fleet";
import { isForbiddenError } from "./fleet-errors";
import { NeedsLiveApi } from "./NeedsLiveApi";
import { OverridePanel } from "./OverridePanel";
import { ReasonPanel } from "./ReasonPanel";
import { ReassignPanel } from "./ReassignPanel";
import styles from "./DeliveryDetailClient.module.css";

type Load =
  | { token: number; state: "ready"; delivery: AdminDeliveryDetail; at: number }
  | { token: number; state: "missing" }
  | { token: number; state: "error"; message: string; forbidden: boolean };

type Panel = "reassign" | "cancel" | "override";

const WHEN: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function When({ iso }: { iso: string }) {
  return <time dateTime={iso}>{formatDate(iso, WHEN)}</time>;
}

function Phone({ number }: { number: string }) {
  return (
    <a className={styles.link} href={`tel:${number.replace(/\s+/g, "")}`}>
      {number}
    </a>
  );
}

/**
 * A rider's name as a link to their record (`/admin/riders/:id`) — the one
 * place an operator looking at a stuck delivery can reach the person: their
 * phone, their documents, their cash. The word after it ("· Scooter") is text.
 */
function RiderName({ id, name }: { id: string; name: string }) {
  return (
    <Link href={`/admin/riders/${encodeURIComponent(id)}`} className={styles.link}>
      {name}
    </Link>
  );
}

/** A timeline line, with the rider it names (if any) drawn as a link and every other word left as text. */
function EventLabel({ event }: { event: TimelineEvent }) {
  const split = event.rider ? splitAtName(event.label, event.rider.name) : null;
  if (!event.rider || !split) return <>{event.label}</>;
  return (
    <>
      {split[0]}
      <RiderName id={event.rider.id} name={event.rider.name} />
      {split[1]}
    </>
  );
}

/**
 * `/admin/deliveries/[id]` — one delivery, whole: who has it, where it is in
 * its story, the pickup and drop, and the three things an operator can do.
 *
 * **Every action is an inline two-step, and its sentence comes first**
 * (`lib/fleet/delivery-copy.ts`). Reassign and put-back-in-the-queue are one
 * panel (`ReassignPanel`); cancel and mark-delivered are built on
 * `ReasonPanel` and ask why, because the reason is recorded. Marking a
 * delivery delivered by hand (`OverridePanel`) carries the strongest sentence
 * on the page: it skips the buyer's code and the drop photo and, when it is
 * the last parcel, closes the order and starts the buyer's return window — and
 * for a cash-on-delivery delivery a rider holds it also asks whether the rider
 * collected the cash, and writes that to their ledger. Which buttons appear is a mirror of the
 * server's refusals (`deliveryActionsFor`); the server still answers with its
 * own sentence, shown verbatim, when the delivery moved on underneath.
 *
 * **Proof photos are listed, not shown.** There is no admin route that streams
 * one, and the stored path is a public `/uploads/` one, so the screen says
 * *that* a photo exists and when, and that it cannot be viewed here yet. The
 * path is never rendered or linked.
 *
 * **The buyer's delivery code is behind a reveal.** The order's own number
 * (HK2042) comes with the delivery (round-2 contract S-5) — the best-effort
 * order lookup round 1 needed is gone — and every rider named on the page,
 * the holder and each one in the timeline, links to their record.
 *
 * **A failed read is a Notice with Try again**; a 404 is "we couldn't find
 * that delivery"; a 403 is "not your section". None of them is an empty page.
 */
export function DeliveryDetailClient({ deliveryId }: { deliveryId: string }) {
  const { ready, role } = useAuth();
  const isAdmin = ready && role === "admin";
  const mock = isMockMode();

  const [reloadToken, setReloadToken] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    if (!isAdmin || mock) return;
    let ignore = false;
    getDelivery(deliveryId)
      .then((delivery) => {
        if (ignore) return;
        setLoad(
          delivery
            ? { token: reloadToken, state: "ready", delivery, at: Date.now() }
            : { token: reloadToken, state: "missing" },
        );
      })
      .catch((error: unknown) => {
        if (ignore) return;
        setLoad({
          token: reloadToken,
          state: "error",
          message: apiErrorMessage(error, "We could not load this delivery."),
          forbidden: isForbiddenError(error),
        });
      });
    return () => {
      ignore = true;
    };
  }, [isAdmin, mock, deliveryId, reloadToken]);

  // After a panel opens, closes or completes, put focus where the person is
  // working — the swap would otherwise drop it to `<body>`.
  useEffect(() => {
    const selector = pendingFocus.current;
    if (!selector) return;
    pendingFocus.current = null;
    rootRef.current?.querySelector<HTMLElement>(selector)?.focus();
  });

  function openPanel(next: Panel) {
    setOutcome(null);
    setPanel(next);
  }

  function closePanel(returnTo: Panel) {
    pendingFocus.current = `[data-action="${returnTo}"]`;
    setPanel(null);
  }

  /** The delivery moved on underneath the page (a 409): drop the panel and read it again. */
  function reload() {
    setPanel(null);
    setOutcome(null);
    setReloadToken((n) => n + 1);
  }

  /** Every write answers with the delivery as it now is, so the page is updated from that rather than re-read. */
  function applyUpdate(updated: AdminDeliveryDetail, message: string) {
    setLoad({ token: reloadToken, state: "ready", delivery: updated, at: Date.now() });
    setPanel(null);
    setOutcome(message);
    pendingFocus.current = "[data-actions-heading]";
  }

  if (mock) {
    return (
      <div>
        <PortalPageHeader title="Delivery" back={{ href: "/admin/deliveries", label: "Rider deliveries" }} />
        <NeedsLiveApi what="Deliveries" />
      </div>
    );
  }

  const current = load && load.token === reloadToken ? load : null;

  if (!current) {
    return (
      <div>
        <PortalPageHeader title="Delivery" back={{ href: "/admin/deliveries", label: "Rider deliveries" }} />
        <LoadingRows rows={4} />
      </div>
    );
  }

  if (current.state === "missing") {
    return (
      <NotFoundCard
        title="We couldn’t find that delivery"
        body="It may have been removed, or the address was mistyped. Deliveries are created from an order, and the queue lists every one."
        reference={deliveryId}
        backHref="/admin/deliveries"
        backLabel="Rider deliveries"
      />
    );
  }

  if (current.state === "error") {
    return (
      <div>
        <PortalPageHeader title="Delivery" back={{ href: "/admin/deliveries", label: "Rider deliveries" }} />
        {current.forbidden ? (
          <Notice tone="warning" title="Deliveries are not part of your access">
            {current.message}
          </Notice>
        ) : (
          <Notice
            tone="danger"
            title="This delivery did not load"
            actions={
              <Button size="sm" variant="secondary" onClick={() => setReloadToken((n) => n + 1)}>
                Try again
              </Button>
            }
          >
            {current.message}
          </Notice>
        )}
      </div>
    );
  }

  const d = current.delivery;
  const nowMs = current.at;
  const actions = deliveryActionsFor(d.status);
  const anyAction = actions.reassign || actions.cancel || actions.override;
  const locked = isCodeLocked(d);
  const timeline = buildTimeline(d);
  const lastPing = d.rider ? d.pings[0] : undefined;
  const payText = payLine(d.pay);
  const createdAge = formatAge(d.createdAt, nowMs);
  const pingAge = lastPing ? formatAge(lastPing.recordedAt, nowMs) : "";

  return (
    <div ref={rootRef}>
      <PortalPageHeader
        eyebrow="Delivery"
        title={d.jobNumber}
        back={{ href: "/admin/deliveries", label: "Rider deliveries" }}
        subtitle={
          <>
            <StatusPill status={d.status} label={deliveryStatusLabel(d.status)} tone={deliveryStatusTone(d.status)} />{" "}
            <Link href={`/admin/orders/marketplace/${d.orderId}`} className={styles.link}>
              {d.orderNumber ? `Order ${d.orderNumber}` : "Open the order"}
            </Link>{" "}
            · {d.vendor.name}
          </>
        }
      />

      <div className={styles.stack}>
        {d.status === "failed" ? (
          <Notice tone="warning" title="This delivery failed at the door">
            {d.failureReason ?? "No reason was recorded."} Reassigning is closed for a failed delivery: cancel it, or mark
            it delivered if it was in fact handed over.
          </Notice>
        ) : null}

        {locked ? (
          <Notice tone="warning" title="Locked after wrong delivery codes">
            The rider has entered too many wrong delivery codes, so the app has locked this delivery to support. Marking
            it delivered is the way through; there is no reset.
          </Notice>
        ) : null}

        {d.status === "unassigned" ? (
          <Notice tone="info" title="No rider holds this delivery">
            {createdAge ? `It was created ${createdAge} ago. ` : ""}Riders are offered it automatically only while
            dispatch is switched on; otherwise assign it below.
          </Notice>
        ) : null}

        <Card className={styles.card}>
          <h2 className={styles.cardTitle} tabIndex={-1} data-actions-heading>
            Actions
          </h2>

          {/* Persistent, so what just happened is announced as well as drawn. */}
          <div aria-live="polite" className={styles.live}>
            {outcome ? <Notice tone="success">{outcome}</Notice> : null}
          </div>

          {panel === "reassign" ? (
            <ReassignPanel
              delivery={d}
              onDone={applyUpdate}
              onClose={() => closePanel("reassign")}
              onReload={reload}
            />
          ) : null}

          {panel === "cancel" ? (
            <ReasonPanel
              sentence={cancelSentence()}
              fieldLabel="Why is it being cancelled?"
              fieldHint="Recorded in the audit log with your name."
              confirmLabel="Yes, cancel this delivery"
              busyLabel="Cancelling…"
              dismissLabel="Keep it"
              failureFallback="The delivery could not be cancelled. Try again."
              run={(reason) => cancelDelivery(d.id, reason)}
              onDone={(updated) => applyUpdate(updated, "The delivery is cancelled.")}
              onClose={() => closePanel("cancel")}
              onReload={reload}
            />
          ) : null}

          {panel === "override" ? (
            <OverridePanel
              delivery={d}
              onDone={applyUpdate}
              onClose={() => closePanel("override")}
              onReload={reload}
            />
          ) : null}

          {panel === null && anyAction ? (
            <div className={styles.buttons}>
              {actions.reassign ? (
                <Button
                  size="sm"
                  variant={d.status === "unassigned" ? "primary" : "secondary"}
                  onClick={() => openPanel("reassign")}
                  data-action="reassign"
                >
                  {d.status === "unassigned" ? "Assign a rider" : "Reassign"}
                </Button>
              ) : null}
              {actions.cancel ? (
                <Button size="sm" variant="secondary" onClick={() => openPanel("cancel")} data-action="cancel">
                  Cancel delivery
                </Button>
              ) : null}
              {actions.override ? (
                <Button size="sm" variant="secondary" onClick={() => openPanel("override")} data-action="override">
                  Mark as delivered
                </Button>
              ) : null}
            </div>
          ) : null}

          {panel === null && !anyAction ? (
            <p className={styles.muted}>
              Nothing more can be done here: this delivery is {deliveryStatusLabel(d.status).toLowerCase()}.
            </p>
          ) : null}
        </Card>

        <div className={styles.grid}>
          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>Rider and route</h2>
            <dl className={styles.facts}>
              <Fact label="Rider">
                {d.rider ? (
                  <>
                    <RiderName id={d.rider.id} name={d.rider.name} />
                    {d.rider.vehicleType ? ` · ${vehicleLabel(d.rider.vehicleType)}` : ""}
                  </>
                ) : (
                  "Nobody holds it"
                )}
              </Fact>
              {pingAge ? <Fact label="Last seen">{pingAge} ago (location ping)</Fact> : null}
              <Fact label="Zone">{d.zoneName ?? NO_ZONE_COVERS_PICKUP_DETAIL}</Fact>
              {d.distanceKm !== undefined ? <Fact label="Distance">About {d.distanceKm} km by road</Fact> : null}
              {payText ? <Fact label="Rider’s pay">{payText}</Fact> : null}
              {d.codAmount ? <Fact label="Cash to collect">{formatRupees(d.codAmount)}</Fact> : null}
              <Fact label="Created">
                <When iso={d.createdAt} />
              </Fact>
            </dl>
          </Card>

          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>Pickup — {d.vendor.name}</h2>
            <dl className={styles.facts}>
              <Fact label="Address">
                {[d.pickup.addressLine1, d.pickup.addressLine2, d.pickup.landmark, d.pickup.pincode]
                  .filter(Boolean)
                  .join(", ") || "No pickup address on file."}
              </Fact>
              {d.pickup.phone ? (
                <Fact label="Phone">
                  <Phone number={d.pickup.phone} />
                </Fact>
              ) : null}
            </dl>
          </Card>

          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>Drop — {d.drop.recipientName}</h2>
            <dl className={styles.facts}>
              <Fact label="Address">
                {[d.drop.addressLine1, d.drop.addressLine2, d.drop.city, d.drop.pincode].filter(Boolean).join(", ")}
              </Fact>
              <Fact label="Phone">
                <Phone number={d.drop.phone} />
              </Fact>
              {d.drop.instructions ? <Fact label="Instructions">{d.drop.instructions}</Fact> : null}
            </dl>
          </Card>

          <Card className={styles.card}>
            <h2 className={styles.cardTitle}>Delivery code</h2>
            <p className={styles.muted}>
              The four digits the buyer reads out to the rider. Shown here only for resolving a dispute.
            </p>
            <div className={styles.codeRow}>
              <span className={styles.code} aria-live="polite">
                {showCode ? (d.deliveryOtp ?? "none") : "••••"}
              </span>
              <Button size="sm" variant="secondary" onClick={() => setShowCode((shown) => !shown)}>
                {showCode ? "Hide code" : "Show code"}
              </Button>
            </div>
            {d.otpAttempts > 0 ? (
              <p className={styles.muted}>
                {d.otpAttempts} wrong {d.otpAttempts === 1 ? "code has" : "codes have"} been entered.
              </p>
            ) : null}
          </Card>
        </div>

        <Card className={styles.card}>
          <h2 className={styles.cardTitle}>Timeline</h2>
          <ol className={styles.timeline}>
            {timeline.map((event, index) => (
              <li key={`${event.at}-${index}`} className={styles.event}>
                <span className={styles.eventLabel}>
                  <EventLabel event={event} />
                </span>
                <span className={styles.eventWhen}>
                  <When iso={event.at} />
                </span>
                {event.note ? <span className={styles.eventNote}>{event.note}</span> : null}
              </li>
            ))}
          </ol>
        </Card>

        <Card className={styles.card}>
          <h2 className={styles.cardTitle}>Proof photos</h2>
          {d.proofs.length === 0 ? (
            <p className={styles.muted}>No photos have been taken for this delivery.</p>
          ) : (
            <>
              <ul className={styles.proofs}>
                {d.proofs.map((proof) => (
                  <li key={proof.id}>
                    {proofLabel(proof.stage)}, <When iso={proof.takenAt} />
                    {proof.lat !== undefined && proof.lng !== undefined ? " · with a location" : ""}
                  </li>
                ))}
              </ul>
              <p className={styles.muted}>Proof photos are not viewable here yet.</p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
