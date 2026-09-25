/**
 * Step 8 — the camera capture screen. One `PhotoTile` per document
 * `Rider.vehicleType` owes (`src/onboarding/steps.ts#requiredDocuments`).
 * Uploaded documents are merged into local state as each one finishes,
 * rather than re-fetching `GET /rider/me` after every photo — a re-fetch
 * per tile would flash the whole screen's loading state for a step whose
 * point is taking several photos in a row.
 */
import { useState } from "react";
import { router } from "expo-router";

import type { RiderDocumentState, RiderMe } from "@/api/types";
import { requiredDocuments } from "@/onboarding/steps";
import { useT, type StringKey } from "@/i18n";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { PhotoTile } from "@/components/PhotoTile";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";

export default function DocumentsStep() {
  return <StepGate>{(me) => <DocumentsForm initialData={me} />}</StepGate>;
}

function DocumentsForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [documents, setDocuments] = useState<RiderDocumentState[]>(initialData.documents);

  const required = requiredDocuments(initialData.vehicleType);
  const byKind = new Map(documents.map((d) => [d.kind, d]));
  const allUploaded = required.every((kind) => byKind.has(kind));

  return (
    <Screen
      footer={
        <Button
          onPress={() => router.push("/(onboarding)/zone")}
          disabled={!allUploaded}
          hint={allUploaded ? undefined : "Take every photo below to continue"}
        >
          {t("common.continue")}
        </Button>
      }
    >
      <StepHeader step={7} total={10} title={t("documents.title")} subtitle={t("documents.subtitle")} />
      {required.map((kind) => {
        const doc = byKind.get(kind);
        return (
          <PhotoTile
            key={kind}
            kind={kind}
            label={t(`documents.kind.${kind}` as StringKey)}
            status={doc?.status}
            note={doc?.note}
            onUploaded={(uploaded) =>
              setDocuments((prev) => [...prev.filter((d) => d.kind !== kind), uploaded])
            }
          />
        );
      })}
      {!allUploaded ? (
        <Notice tone="info">
          {`${required.length - documents.filter((d) => required.includes(d.kind)).length} more photo(s) to go.`}
        </Notice>
      ) : null}
    </Screen>
  );
}
