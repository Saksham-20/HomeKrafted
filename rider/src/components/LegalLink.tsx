/**
 * A link to a public legal page, with the fallback the consent step owes:
 * if the OS cannot open it, the address is printed, selectable, so the
 * rider can copy it into whatever browser they do have.
 */
import { StyleSheet, View } from "react-native";

import { useT } from "@/i18n";
import { useOpenDocument } from "@/legal/useOpenDocument";
import { space } from "@/theme";
import { Button, type ButtonVariant } from "./Button";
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

/** `variant` is `secondary` (a boxed button, the consent step's) unless a screen wants the quieter `ghost`, as the sign-in screen does. */
export function LegalLink({ label, url, variant = "secondary" }: { label: string; url: string; variant?: ButtonVariant }) {
  const { open, failedUrl } = useOpenDocument();
  return (
    <View style={styles.wrap}>
      <Button variant={variant} onPress={() => void open(url)}>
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
