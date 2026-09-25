/**
 * A link to a public legal page, with the fallback the consent step owes:
 * if the OS cannot open it, the address is printed, selectable, so the
 * rider can copy it into whatever browser they do have.
 */
import { StyleSheet, View } from "react-native";

import { useT } from "@/i18n";
import { useOpenDocument } from "@/legal/useOpenDocument";
import { space } from "@/theme";
import { Button } from "./Button";
import { Notice } from "./Notice";
import { Text } from "./Text";

export function LegalUrlFallback({ url }: { url: string }) {
  const { t } = useT();
  return (
    <View style={styles.fallback}>
      <Notice tone="info">{t("legal.openFailed")}</Notice>
      <Text variant="small" selectable accessibilityLabel={url}>
        {url}
      </Text>
    </View>
  );
}

export function LegalLink({ label, url }: { label: string; url: string }) {
  const { open, failedUrl } = useOpenDocument();
  return (
    <View style={styles.wrap}>
      <Button variant="secondary" onPress={() => void open(url)}>
        {label}
      </Button>
      {failedUrl ? <LegalUrlFallback url={failedUrl} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  fallback: { gap: space.s2 },
});
