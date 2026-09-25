/**
 * Step 5 — what a rider rides. `vehicleType` decides what's asked next
 * (`isMotor`, mirrored from `src/onboarding/steps.ts#requiredDocuments`'s
 * own rule) and what documents step 7 requires: a bicycle or an e-bike
 * under 250W needs no registration and no driving licence.
 */
import { useState } from "react";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe, VehicleType } from "@/api/types";
import { isValidVehicleNumber, normalizeVehicleNumber } from "@/onboarding/validators";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

const VEHICLE_TYPES: { value: VehicleType; key: "vehicle.bicycle" | "vehicle.ev_bike" | "vehicle.scooter" | "vehicle.motorcycle" }[] = [
  { value: "bicycle", key: "vehicle.bicycle" },
  { value: "ev_bike", key: "vehicle.ev_bike" },
  { value: "scooter", key: "vehicle.scooter" },
  { value: "motorcycle", key: "vehicle.motorcycle" },
];

function isMotor(type: VehicleType | ""): boolean {
  return type === "scooter" || type === "motorcycle";
}

export default function VehicleStep() {
  return <StepGate>{(me) => <VehicleForm initialData={me} />}</StepGate>;
}

function VehicleForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [vehicleType, setVehicleType] = useState<VehicleType | "">(initialData.vehicleType ?? "");
  const [vehicleNumber, setVehicleNumber] = useState(initialData.vehicleNumber ?? "");
  const [dlNumber, setDlNumber] = useState(initialData.dlNumber ?? "");
  const [dlExpiry, setDlExpiry] = useState(initialData.dlExpiry ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const motor = isMotor(vehicleType);
  const vehicleNumberError =
    motor && vehicleNumber.length > 0 && !isValidVehicleNumber(vehicleNumber) ? "That doesn't look like a registration number." : null;

  const ready = Boolean(
    vehicleType &&
      (!motor || (isValidVehicleNumber(vehicleNumber) && dlNumber.trim().length > 0 && dlExpiry.trim().length > 0)),
  );

  async function onContinue() {
    if (!vehicleType) return;
    setSaving(true);
    setError(null);
    try {
      await updateApplication({
        vehicleType,
        vehicleNumber: motor ? normalizeVehicleNumber(vehicleNumber) : undefined,
        dlNumber: motor ? dlNumber.trim() : undefined,
        dlExpiry: motor ? dlExpiry.trim() : undefined,
      });
      router.push("/(onboarding)/identity");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save — try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={onContinue} disabled={!ready || saving} busy={saving}>
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={4} total={10} title={t("vehicle.title")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <ChoiceGroup label={t("vehicle.type")}>
        {VEHICLE_TYPES.map((option) => (
          <ChoiceRow
            key={option.value}
            title={t(option.key)}
            selected={vehicleType === option.value}
            onPress={() => setVehicleType(option.value)}
          />
        ))}
      </ChoiceGroup>
      {motor ? (
        <>
          <Field
            label={t("vehicle.number")}
            value={vehicleNumber}
            onChangeText={setVehicleNumber}
            autoCapitalize="characters"
            example={t("vehicle.numberExample")}
            error={vehicleNumberError}
          />
          <Field label={t("vehicle.dlNumber")} value={dlNumber} onChangeText={setDlNumber} autoCapitalize="characters" />
          <Field
            label={t("vehicle.dlExpiry")}
            value={dlExpiry}
            onChangeText={setDlExpiry}
            example="YYYY-MM-DD"
          />
        </>
      ) : null}
    </Screen>
  );
}
