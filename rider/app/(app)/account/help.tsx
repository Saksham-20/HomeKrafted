/**
 * Help (docs/RIDER-APP.md R5c + R4): the FAQ, a ticket the rider can raise
 * and follow, and a call to support **only when the platform has
 * published a number** (`GET /rider/legal`'s `supportPhone`). A null number
 * hides the call button and leaves the tickets — there is no placeholder
 * number to dial.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { useT, type StringKey } from "@/i18n";
import { useRiderLegal } from "@/legal/useRiderLegal";
import { dialPhone } from "@/platform/links";
import { newTicketHref } from "@/support/categories";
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
  const { legal } = useRiderLegal();
  const supportPhone = legal?.supportPhone ?? null;
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <Screen
      footer={
        <Button variant="primary" onPress={() => router.push(newTicketHref())}>
          {t("support.newTicket")}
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
        <Button variant="secondary" onPress={() => router.push("/account/tickets")}>
          {t("support.myTickets")}
        </Button>
        {supportPhone ? (
          <Button variant="secondary" onPress={() => void dialPhone(supportPhone)} hint={supportPhone}>
            {t("account.callSupport")}
          </Button>
        ) : null}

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
