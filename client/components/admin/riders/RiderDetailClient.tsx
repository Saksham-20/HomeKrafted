"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NotFoundCard } from "@/components/feedback/NotFoundCard";
import { FormPage, type FormPageSection } from "@/components/portal/FormPage";
import { FormSection } from "@/components/portal/FormSection";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "../AdminPageHeader";
import { FactList } from "./FactList";
import { RiderBankPanel } from "./RiderBankPanel";
import { RiderCashPanel } from "./RiderCashPanel";
import { RiderCompliancePanel } from "./RiderCompliancePanel";
import { RiderDecisionPanel } from "./RiderDecisionPanel";
import { RiderDocumentsPanel } from "./RiderDocumentsPanel";
import { RiderStatusPill } from "./RiderStatusPill";
import { useAuth } from "@/lib/auth/AuthContext";
import { getAdminRider } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError, isMockMode } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import { deletionNoticeBody, deletionNoticeTitle, wasEverApproved } from "@/lib/admin-riders/rider-actions";
import {
  AADHAAR_STORAGE_NOTE,
  aadhaarMasked,
  consentRows,
  emergencyContact,
  formatDateTime,
  homeAddress,
} from "@/lib/admin-riders/rider-facts";
import { hasStamp, riderDisplayName, vehicleLabel } from "@/lib/admin-riders/riders-queue";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderDetailClient.module.css";

export interface RiderDetailClientProps {
  riderId: string;
}

/**
 * `/admin/riders/[id]` (R4) — one rider, whole: the decision, what they
 * submitted, their documents, their cash, and the compliance record.
 *
 * **Opening this page views nothing sensitive.** The read is masked, no
 * document is fetched, and the bank number stays hidden: each of those is
 * a button, because each is an audit row on the server.
 *
 * Every action re-reads the rider (`reloadToken`) instead of trusting the
 * response's shape, and keeps showing the last record while it does, so a
 * decision never blanks the page. A failed read is a Notice with Try again
 * — never "not found" (which is a 404 and only a 404).
 */
export function RiderDetailClient({ riderId }: RiderDetailClientProps) {
  const { ready, role, user } = useAuth();
  const mock = isMockMode();
  // `undefined` is loading; `null` is a confirmed 404.
  const [rider, setRider] = useState<AdminRiderDetail | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [outcome, setOutcome] = useState<string | null>(null);

  useEffect(() => {
    if (mock || !ready || role !== "admin") return;
    const controller = new AbortController();
    let cancelled = false;
    getAdminRider(riderId, { signal: controller.signal })
      .then((next) => {
        if (cancelled) return;
        setRider(next ?? null);
        setLoadError(null);
        setUnavailable(null);
      })
      .catch((caught: unknown) => {
        if (cancelled || (caught instanceof Error && caught.name === "AbortError")) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setRider(null);
          return;
        }
        if (caught instanceof ApiError && caught.status === 403) {
          setUnavailable(caught.message);
          return;
        }
        setLoadError(apiErrorMessage(caught, "Couldn't load this rider. Try again."));
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mock, ready, role, riderId, reloadToken]);

  /**
   * A panel's action landed: say so, and re-read the rider. Focus is each
   * panel's own job (it knows which control it replaced); this only
   * announces, and the announcement is sticky at the top of the viewport so
   * it is on screen even when the button was pressed eight documents down.
   */
  function done(message: string) {
    setOutcome(message);
    setReloadToken((n) => n + 1);
  }

  /** A new action started: last action's confirmation must not sit beside this one's refusal. */
  function begin() {
    setOutcome(null);
  }

  const back = { href: "/admin/riders", label: "Riders" };

  if (mock) {
    return (
      <div>
        <AdminPageHeader title="Rider" back={back} />
        <Notice tone="info" title="This screen needs the live API">
          Riders exist only on a real server, and this panel does not invent any — so there is nothing to
          show while the app runs against mock data.
        </Notice>
      </div>
    );
  }

  if (unavailable) {
    return (
      <div>
        <AdminPageHeader title="Rider" back={back} />
        <Notice tone="warning" title="You can't open this section">
          {unavailable}
        </Notice>
      </div>
    );
  }

  if (loadError && !rider) {
    return (
      <div>
        <AdminPageHeader title="Rider" back={back} />
        <Notice
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setReloadToken((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      </div>
    );
  }

  if (!ready || rider === undefined) {
    return (
      <div>
        <AdminPageHeader title="Rider" back={back} />
        <LoadingRows rows={5} />
      </div>
    );
  }

  if (rider === null) {
    return (
      <NotFoundCard
        title="We couldn’t find that rider"
        body="No rider matches this link. They may have been removed, or the link is out of date."
        reference={riderId}
        backHref="/admin/riders"
        backLabel="Back to riders"
      />
    );
  }

  const name = riderDisplayName(rider);
  const scopes = user?.adminScopes;
  // Courtesy, not the gate: the server's 403 is. Unknown scopes are offered
  // the form and read the sentence if it is refused.
  const canAdjustCash = !scopes || scopes.includes("finance");
  const asked = hasStamp(rider.deletionRequestedAt);
  const showCompliance =
    rider.status === "approved" ||
    rider.status === "suspended" ||
    rider.status === "deactivated" ||
    hasStamp(rider.govRegisteredAt);

  const sections: FormPageSection[] = [
    { id: "decision", label: "Decision" },
    { id: "application", label: "Application" },
    { id: "documents", label: "Documents" },
    { id: "cash", label: "Cash" },
    ...(showCompliance ? [{ id: "compliance", label: "Gig-worker portal" }] : []),
    { id: "consents", label: "Consents" },
    { id: "bank", label: "Bank details" },
  ];

  return (
    <div>
      <AdminPageHeader
        title={name}
        eyebrow="Rider"
        back={back}
        subtitle={[rider.phone, rider.email].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <RiderStatusPill status={rider.status} />
            {rider.isOnline ? <span className={styles.online}>Online now</span> : null}
          </>
        }
      />

      {/* Always in the DOM, so a screen reader is already listening when the text arrives. */}
      <div role="status" aria-live="polite" className={styles.outcome}>
        {outcome ? (
          <Notice tone="success" onDismiss={() => setOutcome(null)}>
            {outcome}
          </Notice>
        ) : null}
      </div>

      {loadError ? (
        <Notice
          tone="warning"
          title="This page may be out of date"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setReloadToken((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      ) : null}

      {asked ? (
        <Notice tone="warning" title={deletionNoticeTitle(formatDate(rider.deletionRequestedAt as string))}>
          {deletionNoticeBody(rider.status, !wasEverApproved(rider)).map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </Notice>
      ) : null}

      <FormPage sections={sections}>
        <RiderDecisionPanel rider={rider} name={name} onBegin={begin} onDone={done} />

        <FormSection
          id="application"
          title="Application"
          description={`What the rider submitted. ${AADHAAR_STORAGE_NOTE}`}
        >
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>Personal</h3>
            <FactList
              facts={[
                { label: "Full name", value: rider.fullName },
                { label: "Date of birth", value: rider.dateOfBirth ? formatDate(rider.dateOfBirth) : undefined },
                { label: "Gender", value: rider.gender },
                { label: "Phone", value: rider.phone, mono: true },
                { label: "Email", value: rider.email },
                { label: "Languages", value: rider.languages.length > 0 ? rider.languages.join(", ") : undefined },
                { label: "Home address", value: homeAddress(rider), wide: true },
                { label: "Emergency contact", value: emergencyContact(rider), wide: true },
              ]}
            />
          </div>
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>Vehicle and licence</h3>
            <FactList
              facts={[
                { label: "Vehicle", value: vehicleLabel(rider.vehicleType) },
                { label: "Registration number", value: rider.vehicleNumber, mono: true },
                { label: "Driving licence number", value: rider.dlNumber, mono: true },
                { label: "Licence expires", value: rider.dlExpiry ? formatDate(rider.dlExpiry) : undefined },
              ]}
            />
          </div>
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>Identity</h3>
            <FactList
              facts={[
                { label: "Aadhaar", value: aadhaarMasked(rider.aadhaarLast4), mono: true },
                { label: "PAN", value: rider.panNumber, mono: true },
              ]}
            />
          </div>
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>On the platform</h3>
            <FactList
              facts={[
                { label: "Zone", value: rider.zoneName },
                { label: "T-shirt size", value: rider.tshirtSize },
                { label: "Deliveries completed", value: String(rider.deliveredCount) },
                { label: "Rating", value: rider.rating !== undefined ? `${rider.rating.toFixed(1)} out of 5` : "No ratings yet" },
                { label: "Applied", value: formatDate(rider.createdAt) },
                { label: "Submitted", value: rider.submittedAt ? formatDate(rider.submittedAt) : "Not submitted yet" },
                { label: "Approved", value: rider.approvedAt ? formatDate(rider.approvedAt) : "Not yet" },
              ]}
            />
          </div>
        </FormSection>

        <RiderDocumentsPanel rider={rider} name={name} onBegin={begin} onDone={done} />

        <RiderCashPanel rider={rider} name={name} canAdjust={canAdjustCash} onBegin={begin} onDone={done} />

        {showCompliance ? <RiderCompliancePanel rider={rider} name={name} onBegin={begin} onDone={done} /> : null}

        <FormSection
          id="consents"
          title="Consents"
          description="What the rider accepted, and when. A version identifies the text they saw."
        >
          <FactList
            facts={consentRows(rider.consents).map((row) => ({
              label: row.label,
              value: row.at
                ? `${row.version ? `Version ${row.version} · accepted` : "Accepted"} ${formatDateTime(row.at)}`
                : row.version
                  ? `Version ${row.version}, no time recorded`
                  : "Not given",
              wide: true,
            }))}
          />
        </FormSection>

        <RiderBankPanel rider={rider} />
      </FormPage>
    </div>
  );
}
