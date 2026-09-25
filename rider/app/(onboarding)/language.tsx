/**
 * Step 1 of the plan's onboarding journey (docs/RIDER-APP.md §2.1) — asked
 * before anything else, because English/हिन्दी/ਪੰਜਾਬੀ decides how every
 * later screen reads. Filed under `(onboarding)/` per the R5a file tree,
 * separate from `Rider.languages` ("languages you speak," the Personal
 * step) — this is the app's own display language, gated by a local flag
 * rather than a server field (`src/i18n#hasConfirmedLanguage`).
 */
import { useState } from "react";
import { router } from "expo-router";

import { LANGUAGES, setLanguageConfirmed, useT, type Language } from "@/i18n";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { space } from "@/theme";
import { StyleSheet, View } from "react-native";

export default function LanguageStep() {
  const { language, setLanguage, t } = useT();
  const [selected, setSelected] = useState<Language>(language);

  async function confirm() {
    setLanguage(selected);
    await setLanguageConfirmed();
    router.replace("/(onboarding)/consents");
  }

  return (
    <Screen
      footer={
        <Button onPress={confirm} hint={t("common.continue")}>
          {t("common.continue")}
        </Button>
      }
    >
      <View style={styles.header}>
        <Text variant="h2" accessibilityRole="header">
          {t("language.title")}
        </Text>
        <Text variant="body" color="muted">
          {t("language.subtitle")}
        </Text>
      </View>
      <ChoiceGroup label={t("language.title")}>
        {LANGUAGES.map((option) => (
          <ChoiceRow
            key={option.code}
            title={option.nativeLabel}
            selected={selected === option.code}
            onPress={() => setSelected(option.code)}
          />
        ))}
      </ChoiceGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.s2 },
});
