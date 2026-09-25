"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormSection } from "@/components/portal/FormSection";
import { Notice } from "@/components/portal/Notice";
import { FactList } from "./FactList";
import { getAdminRider } from "@/lib/api/admin-riders";
import { apiErrorMessage } from "@/lib/api/errors";
import type { AdminRiderDetail } from "@/lib/types/rider-admin";
import styles from "./RiderBankPanel.module.css";

export interface RiderBankPanelProps {
  rider: AdminRiderDetail;
}

/**
 * Where the rider is paid (R4). The account number arrives **masked**; the
 * full number is one explicit button away, and pressing it is an audit row
 * on the server (`rider.bank_reveal`). It is held in this component's
 * state only, and pressing Hide — or leaving the page — throws it away.
 *
 * The reveal asks for the whole record again with `?reveal=bank` and takes
 * only the account number from it, so the rest of the page keeps showing
 * what it already had.
 */
export function RiderBankPanel({ rider }: RiderBankPanelProps) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasAccount = Boolean(rider.bankAccountNumber);

  async function handleReveal() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const full = await getAdminRider(rider.id, { revealBank: true });
      const number = full?.bankAccountNumber;
      if (!number) {
        setError("The server did not send the full number. Nothing is shown — try again.");
        return;
      }
      setRevealed(number);
    } catch (caught) {
      setError(apiErrorMessage(caught, "Couldn't reveal the account number. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormSection
      id="bank"
      title="Bank details"
      description="The account payouts go to. The number is masked until you reveal it, and each reveal is recorded in the audit log."
    >
      <FactList
        facts={[
          { label: "Account holder", value: rider.bankAccountName },
          {
            label: "Account number",
            mono: true,
            value: revealed ?? rider.bankAccountNumber,
          },
          { label: "IFSC", value: rider.bankIfsc, mono: true },
          { label: "UPI ID", value: rider.upiId, mono: true },
        ]}
      />
      {hasAccount ? (
        <div className={styles.row}>
          {revealed ? (
            <Button size="sm" variant="secondary" onClick={() => setRevealed(null)}>
              Hide account number
            </Button>
          ) : (
            // Not `disabled` while it runs: a browser drops focus from a control that
            // becomes disabled, and a keyboard user would land on the page. The handler
            // ignores a second press instead — each reveal is an audit row.
            <Button size="sm" variant="secondary" onClick={handleReveal}>
              {busy ? "Revealing…" : "Reveal bank details"}
            </Button>
          )}
        </div>
      ) : (
        <p className={styles.none}>No bank account number is on file for this rider.</p>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </FormSection>
  );
}
