/**
 * Phone → OTP → enrol, one screen (docs/RIDER-APP.md §5's own file tree
 * lists `login.tsx` as "phone → OTP", same shape as `mobile/app/
 * login.tsx`'s single-file two-mode pattern, minus the password mode —
 * D3: a rider signs in by phone OTP only.
 *
 * **Enrolment happens here, transparently, right after the code
 * verifies.** `POST /rider-enrolment` is what turns a brand-new or
 * returning `consumer`-role account into a `rider` one and mints the
 * token pair the rest of the app reads its role from; it is idempotent
 * for an existing rider, so a returning rider pays for one extra request
 * and notices nothing. A `seller`/`admin` account gets a 409, and this
 * screen signs the just-created session back out rather than leaving
 * somebody stuck signed in as a consumer they can't do anything with here.
 */
import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { requestOtp, verifyOtp } from "@/api/auth";
import { enrolRider } from "@/api/rider";
import { ApiError } from "@/api/http";
import { looksLikeIndianMobile } from "@/auth/phone";
import { useAuth } from "@/auth/AuthContext";
import { useT } from "@/i18n";
import { publicPrivacyUrl } from "@/legal/publicLinks";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { LegalLink } from "@/components/LegalLink";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";

export default function Login() {
  const { t } = useT();
  const { signIn, signOut } = useAuth();

  const [phone, setPhone] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = looksLikeIndianMobile(phone);
  // Where the number is first typed, the privacy policy is one tap away (Play asks for it in the
  // app at this point). Built from the API's origin — the rider legal read needs a session.
  const privacyUrl = publicPrivacyUrl();

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      await requestOtp(phone);
      setCodeSent(true);
      setNotice(`${t("login.codeSentTo")} ${phone}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send that code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyAndEnrol() {
    setBusy(true);
    setError(null);
    try {
      const otpResult = await verifyOtp(phone, code);
      await signIn(otpResult);

      try {
        const enrolResult = await enrolRider();
        await signIn(enrolResult);
      } catch (enrolErr) {
        if (enrolErr instanceof ApiError && enrolErr.status === 409) {
          // Not a rider-eligible number. Undo the sign-in we just did —
          // otherwise this account is stuck signed in with nowhere to go.
          await signOut();
        }
        throw enrolErr;
      }

      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(t("login.existingAccount"));
      } else {
        setError(err instanceof Error ? err.message : "That code didn't work.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={styles.root} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <Image
            source={require("../assets/icon.png")}
            style={styles.mark}
            resizeMode="contain"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text variant="h2" accessibilityRole="header">
            {t("login.title")}
          </Text>
          <Text variant="body" color="muted">
            {t("login.subtitle")}
          </Text>
        </View>

        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Field
          label={t("login.phoneLabel")}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          example={t("login.phoneExample")}
          editable={!codeSent}
        />

        {!codeSent ? (
          <Button onPress={sendCode} disabled={!ready || busy} busy={busy}>
            {t("login.sendCode")}
          </Button>
        ) : (
          <>
            <Field
              label={t("login.codeLabel")}
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={8}
            />
            <Button onPress={verifyAndEnrol} disabled={code.length < 4 || busy} busy={busy}>
              {t("login.verify")}
            </Button>
            <Button
              variant="ghost"
              onPress={() => {
                setCodeSent(false);
                setCode("");
                setNotice(null);
              }}
              disabled={busy}
            >
              {t("login.changeNumber")}
            </Button>
          </>
        )}

        {privacyUrl ? <LegalLink label={t("consents.readPrivacy")} url={privacyUrl} variant="ghost" /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  root: { padding: space.s5, gap: space.s4, flexGrow: 1, justifyContent: "center" },
  brand: { gap: space.s2, alignItems: "flex-start" },
  mark: { width: 72, height: 72, marginBottom: space.s3, borderRadius: 16 },
});
