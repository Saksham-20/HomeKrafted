import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { deleteMyAccount } from "@shared/api/auth";
import { apiErrorMessage } from "@shared/api/errors";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { space } from "@/theme";

/**
 * "Delete my account" (2026-12-13) — App Store 5.1.1(v) and Play both
 * require it inside the app. Two steps on the screen, no system alert. The
 * server refuses with a sentence while an order, a meal plan or wallet money
 * is outstanding (`AccountDeletionService`); it is shown as-is. Shoppers
 * only — a HomeKrafter account is closed by an admin.
 */
export function DeleteAccountCard() {
  const { role, signOut } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (role !== "consumer") return null;

  async function remove() {
    setWorking(true);
    setError(null);
    try {
      await deleteMyAccount();
      await signOut();
      router.replace("/");
    } catch (cause) {
      setError(apiErrorMessage(cause, "We couldn't delete your account. Please try again."));
      setWorking(false);
    }
  }

  return (
    <Card style={styles.section}>
      <Eyebrow>Delete your account</Eyebrow>
      {confirming ? (
        <>
          <Text variant="body">
            {"This can't be undone. Your basket, wishlist and saved addresses go now. Past orders are kept for our tax records, without your name on them."}
          </Text>
          <View style={styles.actions}>
            <Button variant="primary" onPress={() => void remove()} busy={working}>
              Yes, delete my account
            </Button>
            <Button variant="secondary" onPress={() => setConfirming(false)} disabled={working}>
              Keep my account
            </Button>
          </View>
        </>
      ) : (
        <>
          <Text variant="small" color="muted">
            Removes your name, email, phone, addresses and sign-in from Homekrafted.
          </Text>
          <Button variant="secondary" onPress={() => setConfirming(true)}>
            Delete my account
          </Button>
        </>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.s3 },
  actions: { gap: space.s3 },
});
