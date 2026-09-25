/**
 * Step 3 — full name, DOB (18+ enforced), home address, languages spoken.
 * `fullName` is the KYC name ("as on Aadhaar") — a different field from
 * `User.name`, which the OTP sign-in set to a generic fallback and which
 * no screen in this app otherwise shows.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { updateApplication } from "@/api/rider";
import type { RiderMe } from "@/api/types";
import { isAdult, isValidPincode } from "@/onboarding/validators";
import { useT } from "@/i18n";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { StepGate } from "@/components/StepGate";
import { StepHeader } from "@/components/StepHeader";
import { space } from "@/theme";

const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export default function PersonalStep() {
  return <StepGate>{(me) => <PersonalForm initialData={me} />}</StepGate>;
}

function PersonalForm({ initialData }: { initialData: RiderMe }) {
  const { t } = useT();
  const [fullName, setFullName] = useState(initialData.fullName ?? "");
  const [dob, setDob] = useState(initialData.dateOfBirth ?? "");
  const [gender, setGender] = useState(initialData.gender ?? "");
  const [email, setEmail] = useState(initialData.email ?? "");
  const [homeLine1, setHomeLine1] = useState(initialData.homeLine1 ?? "");
  const [homeLine2, setHomeLine2] = useState(initialData.homeLine2 ?? "");
  const [homeCity, setHomeCity] = useState(initialData.homeCity ?? "");
  const [homePincode, setHomePincode] = useState(initialData.homePincode ?? "");
  const [languages, setLanguages] = useState((initialData.languages ?? []).join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dobError = dob.length > 0 && !isAdult(dob, new Date()) ? "You must be 18 or older to ride." : null;
  const pincodeError = homePincode.length > 0 && !isValidPincode(homePincode) ? "That's not a 6-digit pincode." : null;

  const languageList = languages
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);

  const ready =
    fullName.trim().length > 0 &&
    isAdult(dob, new Date()) &&
    homeLine1.trim().length > 0 &&
    homeCity.trim().length > 0 &&
    isValidPincode(homePincode) &&
    languageList.length > 0;

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await updateApplication({
        fullName: fullName.trim(),
        dateOfBirth: dob.trim(),
        gender: gender || undefined,
        email: email.trim() || undefined,
        homeLine1: homeLine1.trim(),
        homeLine2: homeLine2.trim() || undefined,
        homeCity: homeCity.trim(),
        homePincode: homePincode.trim(),
        languages: languageList,
      });
      router.push("/(onboarding)/emergency");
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
      <StepHeader step={2} total={10} title={t("personal.title")} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label={t("personal.fullName")} value={fullName} onChangeText={setFullName} autoCapitalize="words" />
      <Field
        label={t("personal.dob")}
        value={dob}
        onChangeText={setDob}
        example="1998-04-12"
        help="YYYY-MM-DD"
        error={dobError}
        keyboardType="numbers-and-punctuation"
      />
      <View style={styles.block}>
        <ChoiceGroup label={t("personal.gender")}>
          {GENDERS.map((g) => (
            <ChoiceRow key={g.value} title={g.label} selected={gender === g.value} onPress={() => setGender(g.value)} />
          ))}
        </ChoiceGroup>
      </View>
      <Field
        label={`${t("personal.email")} (${t("common.optional")})`}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Field label={t("personal.homeLine1")} value={homeLine1} onChangeText={setHomeLine1} />
      <Field
        label={`${t("personal.homeLine2")} (${t("common.optional")})`}
        value={homeLine2}
        onChangeText={setHomeLine2}
      />
      <Field label={t("personal.homeCity")} value={homeCity} onChangeText={setHomeCity} />
      <Field
        label={t("personal.homePincode")}
        value={homePincode}
        onChangeText={setHomePincode}
        keyboardType="number-pad"
        maxLength={6}
        error={pincodeError}
      />
      <Field
        label={t("personal.languages")}
        value={languages}
        onChangeText={setLanguages}
        help="Separate with commas — e.g. Hindi, Punjabi, English"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.s2 },
});
