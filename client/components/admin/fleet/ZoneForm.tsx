"use client";

import { useState, type ClipboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, FieldGrid, Input } from "@/components/portal/Field";
import { FormPage } from "@/components/portal/FormPage";
import { FormSection } from "@/components/portal/FormSection";
import { Notice } from "@/components/portal/Notice";
import { SaveBar } from "@/components/portal/SaveBar";
import { createZone, updateZone } from "@/lib/api/admin-zones";
import { apiErrorMessage } from "@/lib/api/errors";
import {
  EMPTY_ZONE_FORM,
  firstZoneError,
  splitCoordinatePair,
  toZoneForm,
  validateZoneForm,
  zoneAdvisories,
  zoneInputFrom,
  zonePatch,
  type ZoneFormErrors,
  type ZoneFormField,
  type ZoneFormValues,
} from "@/lib/fleet/zone-form";
import { zoneDetailsDescription } from "@/lib/fleet/zone-copy";
import { isDirty } from "@/lib/portal/dirty";
import type { AdminZone } from "@/lib/types/rider-fleet";
import styles from "./ZoneForm.module.css";

export interface ZoneFormProps {
  /** Present for an edit; absent for a create. */
  zone?: AdminZone;
  /** Whether cells or circles decide who is offered work — the server's flag, `undefined` until it is known. Only changes what the description says. */
  cellsDecide?: boolean;
  onBack: () => void;
  /** `created` tells the list whether to say "created" or stay quiet (an edit reports through the save bar). */
  onSaved: (zone: AdminZone, created: boolean) => void;
}

/**
 * The zone's details — a name, a city, and the circle it opens the map on.
 *
 * **The circle is not the zone any more.** A zone is a set of cells (R7); the
 * circle is where the cell editor opens and the starter set a *new* zone is
 * created with. Editing it moves the map and never the cells, and the
 * description says so (`zoneDetailsDescription`). The cells themselves are
 * `ZoneCellEditor`, one press away from the list.
 *
 * **Create is `alwaysEnabled`; an edit is enabled by `isDirty`, and the
 * baseline is reset from the server's answer** (the portal kit's rule), so
 * the bar does not stay lit after a save. A save sends only the fields that
 * changed (`zonePatch`).
 *
 * **What is checked here is looser than the server on purpose**
 * (`lib/fleet/zone-form.ts`): text that is not a number and a fractional
 * radius are refused before the round trip; the service-area bounds are the
 * server's, and where this file knows them it says so as a warning that
 * never blocks the save. Whatever the server refuses comes back verbatim in
 * the save bar.
 */
export function ZoneForm({ zone, cellsDecide, onBack, onSaved }: ZoneFormProps) {
  const editing = Boolean(zone);
  const [values, setValues] = useState<ZoneFormValues>(() => (zone ? toZoneForm(zone) : EMPTY_ZONE_FORM));
  const [baseline, setBaseline] = useState<ZoneFormValues>(() => (zone ? toZoneForm(zone) : EMPTY_ZONE_FORM));
  const [errors, setErrors] = useState<ZoneFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);

  const dirty = isDirty(baseline, values);
  const advisories = zoneAdvisories(values);

  function change(field: ZoneFormField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setSaved(false);
    // A refusal stays on its field until that field is touched, then goes:
    // an error that outlives the fix reads as the form not having noticed.
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  }

  /** A map copies "30.7333, 76.7794" — put each half in its field instead of both in one. */
  function pasteCoordinates(event: ClipboardEvent<HTMLInputElement>) {
    const pair = splitCoordinatePair(event.clipboardData.getData("text"));
    if (!pair) return;
    event.preventDefault();
    setValues((current) => ({ ...current, centerLat: pair.lat, centerLng: pair.lng }));
    setSaved(false);
    setErrors((current) => ({ ...current, centerLat: undefined, centerLng: undefined }));
  }

  async function handleSave() {
    const found = validateZoneForm(values);
    setErrors(found);
    setSaveError(undefined);

    const first = firstZoneError(found);
    if (first) {
      // "It is marked on the form" is only true if somebody can find the mark.
      document.getElementById(`zone-${first}`)?.focus();
      return;
    }

    setSaving(true);
    setSaved(false);
    try {
      if (zone) {
        const patch = zonePatch(baseline, values);
        if (Object.keys(patch).length === 0) {
          // Only spacing or number spelling differed — nothing to tell the server.
          setBaseline(values);
          setSaved(true);
          return;
        }
        const updated = await updateZone(zone.id, patch);
        const next = toZoneForm(updated);
        setValues(next);
        setBaseline(next);
        setSaved(true);
        onSaved(updated, false);
      } else {
        const created = await createZone(zoneInputFrom(values));
        onSaved(created, true);
      }
    } catch (error) {
      // The server's own sentence — a taken name, a centre outside the
      // service area — is the only thing saying what to change.
      setSaveError(apiErrorMessage(error, "The zone could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormPage>
      <FormSection
        id="zone"
        title={zone ? `Details of ${zone.name}` : "Add a zone"}
        description={zoneDetailsDescription(editing, cellsDecide)}
      >
        <div className={styles.body}>
          <FieldGrid>
            <Field id="zone-name" label="Name" error={errors.name} hint="What riders see when they choose it, like “Chandigarh Central”.">
              <Input
                value={values.name}
                onChange={(event) => change("name", event.target.value)}
                autoComplete="off"
                autoFocus
              />
            </Field>
            <Field id="zone-city" label="City" error={errors.city}>
              <Input
                value={values.city}
                onChange={(event) => change("city", event.target.value)}
                autoComplete="off"
                placeholder="e.g. Chandigarh"
              />
            </Field>
          </FieldGrid>

          <FieldGrid>
            <Field
              id="zone-centerLat"
              label="Centre latitude"
              error={errors.centerLat}
              hint="Right-click the middle of the area on a map and copy its coordinates. Pasting “latitude, longitude” here fills both boxes."
            >
              <Input
                value={values.centerLat}
                onChange={(event) => change("centerLat", event.target.value)}
                onPaste={pasteCoordinates}
                inputMode="decimal"
                autoComplete="off"
                placeholder="30.7333"
              />
            </Field>
            <Field id="zone-centerLng" label="Centre longitude" error={errors.centerLng}>
              <Input
                value={values.centerLng}
                onChange={(event) => change("centerLng", event.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="76.7794"
              />
            </Field>
          </FieldGrid>

          <FieldGrid>
            <Field
              id="zone-radiusKm"
              label="Radius"
              error={errors.radiusKm}
              hint="Whole kilometres, in a straight line rather than by road. 5 to 7 is usual; the server accepts 3 to 10."
            >
              <Input
                value={values.radiusKm}
                onChange={(event) => change("radiusKm", event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                affixEnd="km"
              />
            </Field>
          </FieldGrid>

          {advisories.length > 0 && (
            <Notice tone="warning" title="Check before saving">
              {advisories.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </Notice>
          )}
        </div>
      </FormSection>

      <SaveBar
        dirty={dirty}
        saving={saving}
        saved={saved}
        error={saveError}
        alwaysEnabled={!editing}
        onSave={handleSave}
        onDiscard={() => {
          setValues(baseline);
          setErrors({});
          setSaveError(undefined);
        }}
        saveLabel={editing ? "Save changes" : "Create zone"}
        savingLabel={editing ? "Saving…" : "Creating…"}
      >
        <Button variant="secondary" size="sm" onClick={onBack} disabled={saving}>
          {dirty && editing ? "Discard and go back" : "Back to zones"}
        </Button>
      </SaveBar>
    </FormPage>
  );
}
