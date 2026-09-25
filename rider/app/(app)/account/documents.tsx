/**
 * Document status + re-upload from Account (docs/RIDER-APP.md R5c) —
 * reuses onboarding's `PhotoTile` and `requiredDocumentKinds` rather than
 * building a second capture flow: same camera-only rule (D15), same
 * upload endpoint, same "the admin's rejection reason, verbatim" contract
 * (CLAUDE.md M22).
 */
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useT } from "@/i18n";
import { useRiderMe } from "@/onboarding/useRiderMe";
import { requiredDocuments } from "@/onboarding/steps";
import { Notice } from "@/components/Notice";
import { PhotoTile } from "@/components/PhotoTile";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, space } from "@/theme";

export default function AccountDocumentsScreen() {
  const { t } = useT();
  const me = useRiderMe();

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("documents.accountTitle")}
        </Text>
        <Text variant="body" color="muted">
          {t("documents.accountSubtitle")}
        </Text>

        {me.error ? (
          <Notice tone="danger" onRetry={me.reload}>
            {t("documents.loadError")}
          </Notice>
        ) : me.loading || !me.data ? (
          <ActivityIndicator color={colors.pine} />
        ) : (
          requiredDocuments(me.data.vehicleType).map((kind) => {
            const doc = me.data?.documents.find((d) => d.kind === kind);
            return (
              <PhotoTile
                key={kind}
                kind={kind}
                label={t(`documents.kind.${kind}`)}
                status={doc?.status}
                note={doc?.note}
                onUploaded={() => me.reload()}
              />
            );
          })
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ wrap: { gap: space.s3, paddingTop: space.s6 } });
