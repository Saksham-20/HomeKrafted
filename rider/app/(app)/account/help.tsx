/**
 * Help (docs/RIDER-APP.md R5c): static FAQ + call support. **No ticket
 * list/create here** — `server/src/support` gates `/support/tickets`
 * (`@Controller('support/tickets')`) with no rider-facing category field
 * or role allowance as of this milestone (`SupportTicket` has no
 * `category` column, and the controller was never checked against a
 * `rider` role — see the build report). The R5c brief's own instruction
 * for exactly this case: "if riders aren't allowed yet, show FAQ + call
 * only and say so in the report."
 */
import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";

import { useT, type StringKey } from "@/i18n";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_TEL } from "@/support/contact";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

const FAQ_KEYS: { q: StringKey; a: StringKey }[] = [
  { q: "help.faq.payment.q", a: "help.faq.payment.a" },
  { q: "help.faq.cash.q", a: "help.faq.cash.a" },
  { q: "help.faq.orderIssue.q", a: "help.faq.orderIssue.a" },
  { q: "help.faq.documents.q", a: "help.faq.documents.a" },
  { q: "help.faq.accident.q", a: "help.faq.accident.a" },
  { q: "help.faq.app.q", a: "help.faq.app.a" },
];

export default function HelpScreen() {
  const { t } = useT();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <Screen
      footer={
        <Button variant="primary" onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE_TEL}`)} hint={SUPPORT_PHONE_DISPLAY}>
          {t("account.callSupport")}
        </Button>
      }
    >
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("help.title")}
        </Text>
        <Text variant="body" color="muted">
          {t("help.callSupportBody")}
        </Text>

        <Text variant="cardTitle">{t("help.faqTitle")}</Text>
        <View style={styles.list}>
          {FAQ_KEYS.map((entry, index) => {
            const open = openIndex === index;
            return (
              <Pressable
                key={entry.q}
                onPress={() => setOpenIndex(open ? null : index)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={styles.item}
              >
                <Text variant="body">{t(entry.q)}</Text>
                {open ? (
                  <Text variant="body" color="muted" style={styles.answer}>
                    {t(entry.a)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  list: { gap: space.s2 },
  item: {
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: space.s2,
  },
  answer: { paddingTop: space.s1 },
});
