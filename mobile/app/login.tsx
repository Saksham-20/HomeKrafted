import { useState } from "react";
import { Link, router, useLocalSearchParams } from "expo-router";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { continueWithPassword, requestOtpCode, verifyOtpCode } from "@shared/api/auth";
import { describeIdentifierKind, guessIdentifierKind } from "@shared/auth/identifier";
import { safeReturnTo } from "@shared/auth/return-to";

import { useAuth } from "@/auth/AuthContext";
import { classifyContinueError } from "@/auth/continue-error";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { HIT_SLOP_TAP_TARGET } from "@/components/tap-target";
import { colors, radius, space } from "@/theme";
import { useDockPadding } from "@/components/dock";
import { WEB_ORIGIN } from "@/platform/env";

/**
 * One box, and two doors.
 *
 * **The single field is the whole design (M25).** It takes an email or a
 * phone number and decides which by shape, so nobody has to pick a tab
 * before typing. `guessIdentifierKind` is deliberately **looser** than
 * the server's `libphonenumber-js` parser and must stay that way: a false
 * positive costs one request and a clear 400, while a false negative
 * strands somebody at a dead button with a valid number typed in and
 * nothing to fix. Never tighten it to match.
 *
 * **"Use a code instead" is always visible, not only after a failure.**
 * No provider key is set, so the invite link reaches nobody and an
 * approved HomeKrafter's only working door is the one-time code. A screen
 * that hides it until something goes wrong has made the recovery path
 * conditional on already having failed.
 *
 * **The lockup, because this is the one screen with room for it.** The
 * mark reached the app icon and the splash and no screen inside the app,
 * so the first thing somebody saw after opening it was an unbranded
 * form floating in the middle of an empty canvas. It is the real
 * committed asset (`assets/wordmark.png`, the same file the transactional
 * emails use), never type set to look like it — the wordmark is drawn,
 * and Fraunces approximating it would be a different mark.
 *
 * **Three doors, three weights.** "Continue", "Use a code instead" and
 * "Forgot your password?" were three full-width buttons in a stack, which
 * says they are three equal choices; the first is what almost everybody
 * wants. The code door keeps a button because it is a first-class route
 * for an approved HomeKrafter with no password — it is demoted, not
 * hidden — and the reset drops to a text link.
 *
 * **A 409 switches to the code route by itself.** That status means the
 * account exists with no password — which is exactly an approved
 * HomeKrafter on their first visit. See `continue-error.ts` for why this
 * branch must never be "made consistent" as a 401.
 */
export default function Login() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { signIn } = useAuth();
  const params = useLocalSearchParams<{ next?: string }>();
  const returnTo = safeReturnTo(params.next);

  const [mode, setMode] = useState<"password" | "code">("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const kind = guessIdentifierKind(identifier);
  const ready = kind !== null;

  function land() {
    // `safeReturnTo` already refused anything that could leave the app —
    // a deep link is attacker-supplied by design, so the destination is
    // validated before it is followed, not after.
    router.replace((returnTo ?? "/") as never);
  }

  async function submitPassword() {
    setBusy(true);
    setError(null);
    try {
      const result = await continueWithPassword({
        identifier,
        password,
        name: needsName ? name : undefined,
      });
      await signIn(result);
      land();
    } catch (err) {
      const outcome = classifyContinueError(err);
      if (outcome.kind === "name-required") {
        setNeedsName(true);
        setNotice(outcome.message);
      } else if (outcome.kind === "no-password") {
        // The HomeKrafter case. Move them to the working door rather than
        // reporting a failure they cannot act on.
        setMode("code");
        setNotice(outcome.message);
      } else {
        setError(outcome.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      await requestOtpCode(identifier);
      setCodeSent(true);
      setNotice(`We've sent a code to your ${describeIdentifierKind(kind)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send that code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtpCode(identifier, code, needsName ? name : undefined);
      await signIn(result);
      land();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.flex}
    >
      <ScrollView contentContainerStyle={[styles.root, { paddingBottom: dockPad }]} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <Image
            source={require("../assets/wordmark.png")}
            style={styles.wordmark}
            resizeMode="contain"
            /* The name is the next thing on screen in the heading, so the
               mark is decoration here and announcing it repeats the word. */
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text variant="h2">Sign in</Text>
          <Text variant="small" color="muted">
            {"Email or phone number — we'll work out which."}
          </Text>
        </View>

        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Field
          label="Email or phone"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          example="you@example.com or 98765 43210"
          editable={!codeSent}
        />

        {needsName ? (
          <Field
            label="Your name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            textContentType="name"
          />
        ) : null}

        {mode === "password" ? (
          <>
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
            />
            <Button onPress={submitPassword} disabled={!ready || busy} busy={busy}>
              Continue
            </Button>
          </>
        ) : codeSent ? (
          <>
            <Field
              label="Your code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              // Android's SMS autofill needs the 11-character app hash
              // appended to the message body per build variant, which is
              // a template change on the server and not shipped yet.
              textContentType="oneTimeCode"
            />
            <Button onPress={submitCode} disabled={code.length < 4 || busy} busy={busy}>
              Sign in
            </Button>
          </>
        ) : (
          <Button onPress={sendCode} disabled={!ready || busy} busy={busy}>
            Send me a code
          </Button>
        )}

        <View style={styles.alternates}>
          {/* A rule with the word in it, so the second door reads as an
              alternative to the first rather than a second try at it. */}
          <View style={styles.orRow}>
            <View style={styles.rule} />
            <Text variant="small" color="muted">
              or
            </Text>
            <View style={styles.rule} />
          </View>
          {mode === "password" ? (
            <Button variant="secondary" onPress={() => setMode("code")}>
              Use a code instead
            </Button>
          ) : (
            <Button
              variant="secondary"
              onPress={() => {
                setMode("password");
                setCodeSent(false);
              }}
            >
              Use a password instead
            </Button>
          )}
          {/*
            A text link, not a third full-width button. It pays for its
            target with `hitSlop` and declares that with the testID the
            sweep reads — see `components/tap-target`.
          */}
          <Link href="/forgot-password" asChild>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Forgot your password?"
              testID={HIT_SLOP_TAP_TARGET}
              hitSlop={{ top: 14, bottom: 14, left: 16, right: 16 }}
              style={styles.reset}
              onPress={() => router.push("/forgot-password")}
            >
              <Text variant="small" color="muted">
                Forgot your password?
              </Text>
            </Pressable>
          </Link>
        </View>

        {/* DPDP Act s.5 — the notice comes with the request, on both routes. */}
        <Text variant="small" color="muted">
          {"By continuing you agree to our "}
          <Text
            variant="small"
            color="pine"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${WEB_ORIGIN}/terms`)}
          >
            Terms of use
          </Text>
          {" and confirm you have read our "}
          <Text
            variant="small"
            color="pine"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${WEB_ORIGIN}/privacy`)}
          >
            Privacy policy
          </Text>
          {"."}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  root: { padding: space.s5, gap: space.s4, flexGrow: 1, justifyContent: "center" },
  brand: { gap: space.s2, alignItems: "flex-start" },
  // 120pt against a 360px source is 3×, so it is crisp on every phone
  // this ships to without a second asset.
  wordmark: { width: 120, height: 120 * (206 / 360), marginBottom: space.s3 },
  alternates: { gap: space.s3, marginTop: space.s2 },
  orRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rule: { flexGrow: 1, height: 1, backgroundColor: colors.border2, borderRadius: radius.rPill },
  reset: { alignSelf: "center", paddingVertical: space.s1 },
});
