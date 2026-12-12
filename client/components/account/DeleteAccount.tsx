"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { deleteMyAccount } from "@/lib/api/auth";
import { apiErrorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/AuthContext";
import styles from "./DeleteAccount.module.css";

/**
 * "Delete my account" (2026-12-13) — required by the App Store and Play, and
 * the same promise on the web. A two-step inline confirm in our own type,
 * never `window.confirm`. The server refuses with a sentence while anything
 * is still owed (`AccountDeletionService`); that sentence is shown as-is.
 */
export function DeleteAccount() {
  const router = useRouter();
  const { signOut, role } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setWorking(true);
    setError(null);
    try {
      await deleteMyAccount();
      signOut();
      router.push("/");
    } catch (err) {
      setError(apiErrorMessage(err, "We couldn't delete your account. Please try again."));
      setWorking(false);
    }
  }

  // Shoppers only: a HomeKrafter or team account is closed by an admin.
  if (role !== "consumer") return null;

  return (
    <Card className={styles.card}>
      <h2 className={styles.title}>Delete your account</h2>
      {!confirming ? (
        <>
          <p className={styles.copy}>
            This removes your name, email, phone, addresses and sign-in from Homekrafted.
          </p>
          <button type="button" className={styles.link} onClick={() => setConfirming(true)}>
            <Trash2 size={16} strokeWidth={1.7} aria-hidden="true" /> Delete my account
          </button>
        </>
      ) : (
        <div role="group" aria-label="Confirm account deletion" className={styles.confirm}>
          <p className={styles.copy}>
            <strong>This can&apos;t be undone.</strong> Your basket, wishlist and saved addresses go now. Past
            orders are kept for our tax records, without your name on them. You can make a new account
            later with the same email or phone.
          </p>
          <div className={styles.actions}>
            <Button variant="primary" size="sm" onClick={() => void handleDelete()} disabled={working}>
              {working ? "Deleting…" : "Yes, delete my account"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setConfirming(false)} disabled={working}>
              Keep my account
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}
