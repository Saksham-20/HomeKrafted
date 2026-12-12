import { useState } from "react";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from "react-native";

import { requestPasswordReset } from "@shared/api/auth";
import { LEGAL_ENTITY } from "@shared/legal";

import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/**
 * A reset link, and an honest description of what it can do today.
 *
 * **The screen must not be more helpful than the API.** The endpoint
 * resolves whether or not the address is registered, and its message says
 * "if an account exists" rather than "sent" — deliberately, because an
 * endpoint that answered differently would tell anyone who asks whether a
 * given person shops here. So this reports the same ambiguity rather than
 * inferring a result from a 200.
 *
 * **It also says out loud that email may not arrive.** Resend refuses an
 * unverified sending domain and the DKIM/SPF records are the remaining
 * task, so with the key unset the send degrades to a logged stub. A
 * screen that says "check your inbox" to somebody whose message was never
 * sent has told them to wait for nothing — the same failure the admin
 * approve screen avoids by saying "Approved, but we could not reach
 * them".
 */
export default function ForgotPassword() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const result = await requestPasswordReset(email);
      setSent(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send that link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={[styles.root, { paddingBottom: dockPad }]} keyboardShouldPersistTaps="handled">
        <Text variant="h2">Set a new password</Text>
        <Text variant="small" color="ink3">
          {"We'll email a single-use link. It works once and expires."}
        </Text>

        {error ? <Notice tone="danger">{error}</Notice> : null}
        {sent ? (
          <Notice tone="success" title="Check your email">
            {`${sent} If nothing arrives in a few minutes, email ${LEGAL_ENTITY.supportEmail} and a person will sort it out.`}
          </Notice>
        ) : null}

        <Field
          label="Your email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
        />

        <Button onPress={submit} disabled={!email.includes("@") || busy} busy={busy}>
          Send the link
        </Button>
        <Button variant="ghost" onPress={() => router.back()}>
          Back to sign in
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  root: { padding: space.s5, gap: space.s4, flexGrow: 1, justifyContent: "center" },
});
