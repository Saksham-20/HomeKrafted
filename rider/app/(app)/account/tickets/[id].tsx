/**
 * One ticket's thread (docs/RIDER-APP.md R4): the messages, and a reply
 * box that is disabled — with a sentence saying why — while a message is
 * on its way.
 *
 * The reply box sits under the last message (a docked multi-line box would
 * take a third of a phone screen from the thread it is answering); the
 * Reply button is the screen's docked action.
 *
 * The thread refreshes every half minute while the screen is open (there
 * is no push channel for it until R6's FCM); the reply answers with the
 * whole ticket, which replaces the cached copy so the new message and the
 * server's ordering are what is on screen, not a local guess. A failed
 * send keeps the draft.
 */
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { addTicketMessage, getTicket } from "@/api/support";
import type { SupportMessage } from "@/api/types";
import { useT } from "@/i18n";
import { categoryText, ticketStatusText } from "@/support/categories";
import { TICKETS_KEY, ticketKey } from "@/support/keys";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

const MESSAGE_MAX = 4000;

export default function TicketThreadScreen() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const query = useQuery({
    queryKey: ticketKey(id ?? ""),
    queryFn: () => getTicket(id as string),
    enabled: Boolean(id),
    refetchInterval: 30_000,
  });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSend() {
    const body = draft.trim();
    if (!id || !body) return;
    setSending(true);
    setError(null);
    try {
      const updated = await addTicketMessage(id, body);
      queryClient.setQueryData(ticketKey(id), updated);
      void queryClient.invalidateQueries({ queryKey: TICKETS_KEY });
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("duty.genericError"));
    } finally {
      setSending(false);
    }
  }

  const ticket = query.data;
  const category = ticket ? categoryText(ticket.category, t) : null;

  return (
    <Screen
      footer={
        ticket ? (
          <Button onPress={() => void onSend()} disabled={!draft.trim() || sending} busy={sending}>
            {t("support.reply")}
          </Button>
        ) : undefined
      }
    >
      <View style={styles.wrap}>
        {query.isError ? (
          <Notice tone="danger" onRetry={() => void query.refetch()} retryLabel={t("common.tryAgain")}>
            {t("support.threadLoadError")}
          </Notice>
        ) : null}

        {ticket ? (
          <>
            <Text variant="h2" accessibilityRole="header">
              {ticket.subject}
            </Text>
            <Text variant="small" color="muted">
              {[category, ticketStatusText(ticket.status, t)].filter(Boolean).join(" · ")}
            </Text>
            {ticket.status === "resolved" ? <Notice tone="info">{t("support.resolvedNote")}</Notice> : null}
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <View style={styles.thread}>
              {ticket.messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
            </View>
            {sending ? (
              <Text variant="small" color="muted" accessibilityLiveRegion="polite">
                {t("support.sending")}
              </Text>
            ) : null}
            <Field
              label={t("support.replyLabel")}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={MESSAGE_MAX}
              editable={!sending}
            />
          </>
        ) : query.isPending ? (
          <ActivityIndicator color={colors.pine} />
        ) : null}
      </View>
    </Screen>
  );
}

function MessageBubble({ message }: { message: SupportMessage }) {
  const { t } = useT();
  const mine = message.sender === "user";
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <Text variant="small" color="muted">
        {mine ? t("support.you") : t("support.agent")} ·{" "}
        {new Date(message.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
      </Text>
      <Text variant="body">{message.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s3, paddingTop: space.s6 },
  thread: { gap: space.s3 },
  bubble: {
    gap: space.s1,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    maxWidth: "92%",
  },
  mine: { alignSelf: "flex-end", backgroundColor: colors.pineTint, borderColor: colors.pine },
  theirs: { alignSelf: "flex-start", backgroundColor: colors.surface, borderColor: colors.border },
});
