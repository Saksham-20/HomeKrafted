import { useState } from "react";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";

import { changePassword } from "@shared/api/auth";
import { LEGAL_ENTITY, isPlaceholder } from "@shared/legal";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/**
 * The forced password change — and the most fragile screen in the app.
 *
 * An approved HomeKrafter is handed a username and a temporary password
 * read down a phone, because no provider key is set and the invite link
 * reaches nobody. `User.mustChangePassword` then makes the server refuse
 * every route but this one with a 403 `PASSWORD_CHANGE_REQUIRED`, which
 * `platform/http.ts` routes here from wherever it lands.
 *
 * **The dead end this screen exists to not be.** It asks for "the
 * password you were given" — and a HomeKrafter who signed in with a
 * **one-time code**, the door that exists precisely because the invite
 * reaches nobody, has none. On the web that was an unfillable form with
 * no link off it. `resetPassword` sets a password without the old one and
 * clears the flag, so the way out is `/forgot-password` — a route, not a
 * weaker guard.
 *
 * **And that link goes into an email flow no provider is wired to send.**
 * So this screen also names a person to reach, which is the design
 * review's D3 in full: a link into a dead channel is not an escape hatch.
 * `LEGAL_ENTITY.supportPhone` is still `"TO BE FILLED"`, and printing
 * that at a stranded home cook would be worse than printing nothing — so
 * `isPlaceholder` decides, and the email (which is real) is always shown.
 *
 * **The change mints a fresh token pair**, because it revokes every
 * existing session — including the one this request is authenticated
 * with. Not swapping to it signs the user straight back out.
 */
export default function SetPassword() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { replaceSession, signOut } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const phoneKnown = !isPlaceholder(LEGAL_ENTITY.supportPhone);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const result = await changePassword(current, next);
      await replaceSession(result);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't change that password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={[styles.root, { paddingBottom: dockPad }]} keyboardShouldPersistTaps="handled">
        <Text variant="h2">Choose your own password</Text>
        <Text variant="small" color="ink3">
          {"The password you were given works once. Pick one only you know, and you're set up."}
        </Text>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Field
          label="The password you were given"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
        />
        <Field
          label="Your new password"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          help="At least 8 characters."
        />

        <Button onPress={submit} disabled={!current || next.length < 8 || busy} busy={busy}>
          Save and continue
        </Button>

        <View style={styles.escape}>
          <Text variant="small" color="muted">
            Signed in with a one-time code and never had a password?
          </Text>
          <Button variant="secondary" onPress={() => router.push("/forgot-password")}>
            Set one without the old password
          </Button>
          <Text variant="small" color="muted">
            {phoneKnown
              ? `Stuck? Call us on ${LEGAL_ENTITY.supportPhone} (${LEGAL_ENTITY.supportHours}) or email ${LEGAL_ENTITY.supportEmail} and we'll set you up by hand.`
              : `Stuck? Email ${LEGAL_ENTITY.supportEmail} and we'll set you up by hand.`}
          </Text>
        </View>

        <Button variant="ghost" onPress={() => void signOut().then(() => router.replace("/login"))}>
          Sign out
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  root: { padding: space.s5, gap: space.s4, flexGrow: 1, justifyContent: "center" },
  escape: {
    gap: space.s2,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: space.s4,
    marginTop: space.s2,
  },
});
