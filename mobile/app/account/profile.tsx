/**
 * Your profile — the name, the two identifiers, and the picture.
 *
 * **The server's refusal is shown where the change would have gone.**
 * "email must be an email", "phone must be a valid phone number" — those
 * sentences are the only thing telling somebody what to fix, and until
 * the web fixed this the form stayed open with nothing said.
 *
 * **`""` clears the picture; `undefined` leaves it alone.** The server
 * reads an empty string as "use no picture", so collapsing the two makes
 * removing a picture impossible.
 *
 * **A name is required, the identifiers are not, but at least one has to
 * survive.** Both are unique server-side and either may be absent — a
 * phone-only account is the normal case — but clearing the last one
 * leaves an account nobody can sign in to, so the form refuses that here
 * rather than finding out at the next sign-in.
 */
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { updateUser } from "@shared/api/site";
import { guessIdentifierKind } from "@shared/auth/identifier";

import { useAuth } from "@/auth/AuthContext";
import { AvatarPicker } from "@/components/AvatarPicker";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DeleteAccountCard } from "@/components/DeleteAccountCard";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

interface ProfileForm {
  name: string;
  email: string;
  phone: string;
  avatarSrc: string;
}

export default function ProfileScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user, refreshUser } = useAuth();

  const [form, setForm] = useState<ProfileForm>(() => ({
    name: user?.name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    avatarSrc: user?.avatarSrc ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  function set<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to edit your profile"
          body="Your name, your picture and how we reach you live with your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  const trimmedName = form.name.trim();
  const trimmedEmail = form.email.trim();
  const trimmedPhone = form.phone.trim();

  // Shape only, and deliberately **looser** than the server's parser —
  // the M17 rule. A false positive costs one request and a clear 400; a
  // false negative strands somebody at a dead button with a valid number
  // typed in and nothing to fix.
  const emailLooksWrong = trimmedEmail.length > 0 && guessIdentifierKind(trimmedEmail) !== "email";
  const phoneLooksWrong = trimmedPhone.length > 0 && guessIdentifierKind(trimmedPhone) !== "phone";
  const noWayIn = trimmedEmail.length === 0 && trimmedPhone.length === 0;
  const nameMissing = trimmedName.length === 0;
  const blocked = nameMissing || noWayIn || emailLooksWrong || phoneLooksWrong;

  async function save() {
    // Guarded here, not only by `disabled` — a disabled button is a
    // presentation detail and this handler is reachable from a submit.
    if (blocked) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateUser({
        name: trimmedName,
        email: trimmedEmail || undefined,
        phone: trimmedPhone || undefined,
        // Sent as `""` when cleared, never `undefined`.
        avatarSrc: form.avatarSrc,
      });
      // `updateUser` has already written the server's answer into the
      // keychain; this is what makes React see it.
      refreshUser();
      setSaved(true);
      setShowErrors(false);
    } catch (cause) {
      setError(apiErrorMessage(cause, "We couldn't save your profile. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <PageHeader
          eyebrow="Account"
          title="Your profile"
          lead={"Your name is what a HomeKrafter sees on an order. Your picture is optional."}
        />
      </View>

      <Card style={styles.section}>
        <Eyebrow>Picture</Eyebrow>
        <AvatarPicker
          value={form.avatarSrc}
          onChange={(next) => set("avatarSrc", next)}
          fallbackLetter={(trimmedName || user.name || "?").charAt(0).toUpperCase()}
          disabled={saving}
        />
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Details</Eyebrow>
        <Field
          label="Name"
          value={form.name}
          onChangeText={(text) => set("name", text)}
          autoCapitalize="words"
          autoComplete="name"
          error={showErrors && nameMissing ? "We need a name to put on your orders." : null}
        />
        <Field
          label="Email"
          value={form.email}
          onChangeText={(text) => set("email", text)}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          example="you@example.com"
          error={showErrors && emailLooksWrong ? "That doesn't look like an email address." : null}
        />
        <Field
          label="Phone"
          value={form.phone}
          onChangeText={(text) => set("phone", text)}
          keyboardType="phone-pad"
          autoComplete="tel"
          example="98765 43210"
          help="An Indian mobile number."
          error={showErrors && phoneLooksWrong ? "That doesn't look like a mobile number." : null}
        />

        {showErrors && noWayIn ? (
          <Notice tone="danger">
            {"Keep at least one of these. They are how you sign in, and clearing both would lock you out of your own account."}
          </Notice>
        ) : null}

        {error ? <Notice tone="danger">{error}</Notice> : null}
        {saved ? <Notice tone="success">Profile updated.</Notice> : null}

        <Button onPress={() => void save()} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Your account</Eyebrow>
        <View style={styles.metaRow}>
          <Text variant="body" color="muted">
            Member since
          </Text>
          <Text variant="body">
            {new Date(user.createdAt).toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
            })}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Text variant="body" color="muted">
            Referral code
          </Text>
          <Text variant="body">{user.referralCode}</Text>
        </View>
      </Card>

      <DeleteAccountCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  header: { gap: space.s1 },
  section: { gap: space.s3 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", gap: space.s3 },
});
