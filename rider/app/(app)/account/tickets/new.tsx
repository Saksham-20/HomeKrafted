/**
 * Raise a ticket (docs/RIDER-APP.md R4): what is it about, and what
 * happened. Two questions, not three — the subject line the queue shows is
 * derived from the category and the first line of the message
 * (`deriveSubject`), because a rider on a phone in the middle of a shift
 * types one message, not a form.
 *
 * **"Safety or an accident" says, beside the option, that a ticket is not
 * an alert** — the server makes the same point about that category, and a
 * rider in danger who files a ticket instead of pressing SOS is a rider
 * nobody is looking for.
 *
 * A screen that already knows what the rider is stuck on opens this with
 * the category chosen (`?category=`, one of `SUPPORT_ENTRY_CATEGORY`). An
 * unknown or absent value means nothing is preselected — never a category
 * the server would refuse.
 *
 * **The server's refusal is shown verbatim**, and a send that fails leaves
 * the message in the box: a paragraph typed on a phone is not something to
 * lose to a dropped connection.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import { createTicket } from "@/api/support";
import type { SupportCategory } from "@/api/types";
import { useT } from "@/i18n";
import { CATEGORY_LABEL_KEY, SUPPORT_CATEGORIES, deriveSubject, parseSupportCategory } from "@/support/categories";
import { TICKETS_KEY, ticketKey } from "@/support/keys";
import { Button } from "@/components/Button";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { space } from "@/theme";

/** The server's ceiling on a message (`CreateSupportTicketDto`). */
const MESSAGE_MAX = 4000;

export default function NewTicketScreen() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ category?: string | string[] }>();
  const [category, setCategory] = useState<SupportCategory | undefined>(() => parseSupportCategory(params.category));
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSend = category !== undefined && message.trim().length > 0;

  async function onSend() {
    if (!category || !message.trim()) return;
    setSending(true);
    setError(null);
    try {
      const ticket = await createTicket({
        subject: deriveSubject(category, message),
        channel: "chat",
        category,
        message: message.trim(),
      });
      queryClient.setQueryData(ticketKey(ticket.id), ticket);
      void queryClient.invalidateQueries({ queryKey: TICKETS_KEY });
      router.replace(`/account/tickets/${ticket.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("duty.genericError"));
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen
      footer={
        <Button onPress={() => void onSend()} disabled={!canSend || sending} busy={sending}>
          {t("support.send")}
        </Button>
      }
    >
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("support.newTitle")}
        </Text>

        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Text variant="cardTitle">{t("support.categoryQuestion")}</Text>
        <ChoiceGroup label={t("support.categoryQuestion")}>
          {SUPPORT_CATEGORIES.map((value) => (
            <ChoiceRow
              key={value}
              title={t(CATEGORY_LABEL_KEY[value])}
              // A ticket is read on the desk's schedule, not now. The server's
              // own comment on `safety_accident` asks the app to say so
              // beside the option — it must never read as a way to raise an
              // emergency.
              hint={value === "safety_accident" ? t("support.safetyHint") : undefined}
              selected={category === value}
              disabled={sending}
              onPress={() => setCategory(value)}
            />
          ))}
        </ChoiceGroup>

        <Field
          label={t("support.messageLabel")}
          help={t("support.messageHelp")}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={MESSAGE_MAX}
          editable={!sending}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
});
