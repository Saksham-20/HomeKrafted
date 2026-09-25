"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { getRiderContactSettings, updateRiderContactSettings } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  changedRiderSettings,
  firstProblemField,
  hasRiderSettingChanges,
  phoneAdvice,
  riderSettingGaps,
  validateRiderSettings,
  type RiderContactSettings,
  type RiderSettingField,
} from "@/lib/admin-riders/rider-settings";
import {
  describeRiderSaveFailure,
  riderSettingAccess,
  withoutLockedErrors,
  type RiderSaveFailure,
  type RiderSettingAccess,
} from "@/lib/admin-riders/rider-setting-access";
import styles from "./RiderSettingsSection.module.css";

const NONE_SHOWN: Record<RiderSettingField, boolean> = {
  supportPhone: false,
  emergencyPhone: false,
  companyUpiId: false,
};
const ALL_SHOWN: Record<RiderSettingField, boolean> = {
  supportPhone: true,
  emergencyPhone: true,
  companyUpiId: true,
};

const DESCRIPTION =
  "Two phone numbers and one UPI id the rider app shows. They live here rather than in the app so a number can change without a new release. " +
  "Changing the emergency number also needs the Riders & delivery permission, and changing the company UPI id the Wallet & payouts one — a field you can’t change is greyed out and says so. " +
  "This section saves on its own, with the button below it — the Save settings bar at the bottom of the page does not include it.";

/** Says why a field is greyed out — which permission it needs — ahead of what the field is for. */
function LockedNote({ access }: { access: RiderSettingAccess }) {
  if (!access.locked) return null;
  return (
    <>
      <strong className={styles.locked}>{access.helper}</strong>{" "}
    </>
  );
}

/**
 * The "Rider fleet" section of `/admin/settings` (R4 round 2, contract S-6).
 *
 * **It is self-contained on purpose.** `SettingsClient` keeps one draft and
 * one Save for the nine platform values it has always held, and threading
 * three more through that draft would put a rider phone number one wrong
 * click from being sent with a commission change. So this section loads its
 * own copy, keeps its own baseline (`hasRiderSettingChanges`), and saves
 * **only the keys that changed** — the server writes just what it is given,
 * so neither save can undo the other. The cost is a second Save button, and
 * the description says so.
 *
 * **What a blank costs is shown, not implied.** A blank support phone hides
 * the app's call button and a blank company UPI id hides its pay button
 * (`riderSettingGaps`); the section says so above the fields whenever the
 * stored value is blank, and the status chip stays "Needs details" until
 * both are set. A blank emergency number is never a gap: the app dials 112.
 *
 * **The server's refusal is shown as written.** The client checks less than
 * the server does (`lib/admin-riders/rider-settings.ts`), so a value that
 * passes here can still be refused, and the sentence the server sends —
 * "…must be an international number such as +911800123456…" — is the one
 * that says what to type instead.
 *
 * **Two of the three fields need a second permission (R4 round 3), and a
 * refusal is all-or-nothing.** Changing the emergency number needs the Riders
 * section and the company UPI id the Wallet & payouts one, on top of Settings
 * (`lib/admin-riders/rider-setting-access.ts`). An admin who is known not to
 * hold one sees that field disabled with the permission named; unknown scopes
 * leave it open, because the server is the gate. When the server refuses, its
 * sentence is shown verbatim in an alert together with the fact that the
 * refused save stored **nothing** — including the fields the admin may
 * change — and the draft is left exactly as typed, so nothing has to be typed
 * again. The refusal is never handled by resetting the form.
 */
export function RiderSettingsSection() {
  const [stored, setStored] = useState<RiderContactSettings | undefined>();
  const [draft, setDraft] = useState<RiderContactSettings | undefined>();
  const [loading, setLoading] = useState(true);
  /** No rider settings to edit here: mock mode, or a server older than S-6. Not an error. */
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [shown, setShown] = useState(NONE_SHOWN);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<RiderSaveFailure | undefined>();

  // Courtesy only — the server refuses what these scopes don't cover, and says
  // so in a sentence. Unknown scopes (`undefined`) leave every field open.
  const { user } = useAuth();
  const access = riderSettingAccess(user?.adminScopes);

  const supportRef = useRef<HTMLInputElement>(null);
  const emergencyRef = useRef<HTMLInputElement>(null);
  const upiRef = useRef<HTMLInputElement>(null);
  const refs: Record<RiderSettingField, RefObject<HTMLInputElement | null>> = {
    supportPhone: supportRef,
    emergencyPhone: emergencyRef,
    companyUpiId: upiRef,
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getRiderContactSettings();
        if (cancelled) return;
        setLoadError(null);
        setUnavailable(loaded === undefined);
        setStored(loaded);
        setDraft(loaded);
      } catch (caught) {
        if (cancelled) return;
        setLoadError(apiErrorMessage(caught, "Couldn’t load the rider settings. Try again."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  function edit(patch: Partial<RiderContactSettings>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setSaved(false);
    setError(undefined);
  }

  function reveal(field: RiderSettingField) {
    setShown((current) => (current[field] ? current : { ...current, [field]: true }));
  }

  async function handleSave() {
    if (!stored || !draft) return;
    // A field this admin cannot change is not theirs to fix: what the server
    // holds in it must not stop the ones they can.
    const errors = withoutLockedErrors(validateRiderSettings(draft), access);
    const first = firstProblemField(errors);
    if (first) {
      setShown(ALL_SHOWN);
      const count = Object.keys(errors).length;
      setError({
        sentence: count === 1 ? "One field needs fixing before this can save." : `${count} fields need fixing before this can save.`,
        note: null,
      });
      refs[first].current?.focus();
      return;
    }
    const changed = changedRiderSettings(stored, draft);
    if (Object.keys(changed).length === 0) return;
    setSaving(true);
    setError(undefined);
    try {
      const updated = await updateRiderContactSettings(changed);
      // What the server now holds — normalised (a phone without its spaces) — becomes the baseline.
      setStored(updated);
      setDraft(updated);
      setShown(NONE_SHOWN);
      setSaved(true);
    } catch (caught) {
      // The draft, the baseline and the revealed errors are left exactly as
      // they were: a refusal stores nothing (the server takes the save whole or
      // not at all), so what the admin typed is all they have, and losing the
      // fields the server did not object to would make them type them again.
      setError(describeRiderSaveFailure(caught));
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    if (stored) setDraft(stored);
    setShown(NONE_SHOWN);
    setError(undefined);
    setSaved(false);
  }

  const ready = !loading && !loadError && !unavailable && stored !== undefined && draft !== undefined;
  const dirty = ready && hasRiderSettingChanges(stored, draft);
  const gaps = ready ? riderSettingGaps(stored) : [];
  const errors = ready ? withoutLockedErrors(validateRiderSettings(draft), access) : {};

  const status = !ready
    ? undefined
    : gaps.length > 0
      ? { label: "Needs details", tone: "todo" as const }
      : { label: "Set", tone: "done" as const };

  return (
    <FormSection
      id="settings-rider"
      layout="annotated"
      title="Rider fleet"
      status={status}
      description={DESCRIPTION}
      footer={
        ready ? (
          <>
            <Button variant="primary" size="sm" onClick={handleSave} disabled={!dirty || saving}>
              {saving ? "Saving…" : "Save rider settings"}
            </Button>
            {dirty && !saving && (
              <Button variant="secondary" size="sm" onClick={handleDiscard}>
                Discard
              </Button>
            )}
            <p className={clsx(styles.state, saved && !dirty && !error && styles.stateSaved)} role="status" aria-live="polite">
              {saving ? "" : dirty ? "Unsaved changes in this section" : saved && !error ? "Saved" : ""}
            </p>
          </>
        ) : undefined
      }
    >
      {loading ? (
        <LoadingRows rows={2} />
      ) : loadError ? (
        <Notice
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                setReloadToken((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        >
          {loadError}
        </Notice>
      ) : unavailable ? (
        <Notice tone="info">
          The rider settings are not available on this server. They need the live API with the rider fleet
          released — in mock mode, or against an older server, there is nothing here to change.
        </Notice>
      ) : ready ? (
        <div className={styles.controls}>
          {gaps.length > 0 && (
            <Notice tone="warning" title="The rider app is missing something">
              <ul className={styles.gaps}>
                {gaps.map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            </Notice>
          )}

          <Field
            label="Support phone"
            optional
            className={styles.field}
            error={shown.supportPhone ? errors.supportPhone : undefined}
            hint={
              <>
                The number the rider app calls from its Help screen. Leave it blank and the call button is
                hidden, so riders have no way to ring you from the app.
                {phoneAdvice(draft.supportPhone) ? ` ${phoneAdvice(draft.supportPhone)}` : ""}
              </>
            }
          >
            <Input
              ref={supportRef}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              spellCheck={false}
              placeholder="+911800123456"
              value={draft.supportPhone}
              onChange={(event) => edit({ supportPhone: event.target.value })}
              onBlur={() => reveal("supportPhone")}
            />
          </Field>

          <Field
            label="Emergency phone"
            optional
            className={styles.field}
            error={shown.emergencyPhone ? errors.emergencyPhone : undefined}
            hint={
              <>
                <LockedNote access={access.emergencyPhone} />
                What the rider app’s SOS screen dials. Leave it blank and it dials 112, the national emergency
                number.
                {!access.emergencyPhone.locked && phoneAdvice(draft.emergencyPhone) ? ` ${phoneAdvice(draft.emergencyPhone)}` : ""}
              </>
            }
          >
            <Input
              ref={emergencyRef}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              spellCheck={false}
              placeholder="112"
              disabled={access.emergencyPhone.locked}
              value={draft.emergencyPhone}
              onChange={(event) => edit({ emergencyPhone: event.target.value })}
              onBlur={() => reveal("emergencyPhone")}
            />
          </Field>

          <Field
            label="Company UPI id"
            optional
            className={styles.field}
            error={shown.companyUpiId ? errors.companyUpiId : undefined}
            hint={
              <>
                <LockedNote access={access.companyUpiId} />
                Where riders send the cash they have collected. They see it on the deposit screen and pay from their own
                UPI app, so check it twice — a wrong id sends a rider’s money to a stranger. Leave it blank and the pay
                button is hidden, and riders are told to ask support.
              </>
            }
          >
            <Input
              ref={upiRef}
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="name@bank"
              disabled={access.companyUpiId.locked}
              value={draft.companyUpiId}
              onChange={(event) => edit({ companyUpiId: event.target.value })}
              onBlur={() => reveal("companyUpiId")}
            />
          </Field>

          {error && (
            <Notice tone="danger">
              <p className={styles.failureSentence}>{error.sentence}</p>
              {error.note && <p className={styles.failureNote}>{error.note}</p>}
            </Notice>
          )}
        </div>
      ) : null}
    </FormSection>
  );
}
