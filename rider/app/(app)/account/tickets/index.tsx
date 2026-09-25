/**
 * The rider's own support tickets (docs/RIDER-APP.md R4). Owner-scoped on
 * the server; newest first.
 *
 * **A failed read is a Notice with Try again — never "nothing raised
 * yet".** An empty list is a real answer ("you have not raised anything")
 * and is worded to name who it is about; a network failure is not that
 * answer, and rendering it as one tells somebody with an open payout
 * question that nobody has it.
 */
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";

import { listTickets } from "@/api/support";
import type { SupportTicket } from "@/api/types";
import { useT } from "@/i18n";
import { categoryText, newTicketHref, ticketStatusText } from "@/support/categories";
import { TICKETS_KEY } from "@/support/keys";
import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { colors, radius, space } from "@/theme";

export default function TicketsScreen() {
  const { t } = useT();
  const query = useQuery({ queryKey: TICKETS_KEY, queryFn: listTickets });

  return (
    <Screen footer={<Button onPress={() => router.push(newTicketHref())}>{t("support.newTicket")}</Button>}>
      <View style={styles.wrap}>
        <Text variant="h2" accessibilityRole="header">
          {t("support.title")}
        </Text>

        {query.isError ? (
          <Notice tone="danger" onRetry={() => void query.refetch()} retryLabel={t("common.tryAgain")}>
            {t("support.loadError")}
          </Notice>
        ) : null}

        {query.data ? (
          query.data.length === 0 && !query.isError ? (
            <Text variant="body" color="muted">
              {t("support.empty")}
            </Text>
          ) : (
            <View style={styles.list}>
              {query.data.map((ticket) => (
                <TicketRow key={ticket.id} ticket={ticket} />
              ))}
            </View>
          )
        ) : query.isPending ? (
          <ActivityIndicator color={colors.pine} />
        ) : null}
      </View>
    </Screen>
  );
}

function TicketRow({ ticket }: { ticket: SupportTicket }) {
  const { t } = useT();
  const last = ticket.messages[ticket.messages.length - 1];
  const category = categoryText(ticket.category, t);
  return (
    <Pressable
      onPress={() => router.push(`/account/tickets/${ticket.id}`)}
      accessibilityRole="button"
      accessibilityLabel={ticket.subject}
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
    >
      <View style={styles.cardHeader}>
        <Text variant="body" style={styles.subject} numberOfLines={2}>
          {ticket.subject}
        </Text>
        <Text variant="small" color={ticket.status === "resolved" || ticket.status === "closed" ? "success" : "muted"}>
          {ticketStatusText(ticket.status, t)}
        </Text>
      </View>
      {category ? (
        <Text variant="small" color="muted">
          {category}
        </Text>
      ) : null}
      {last ? (
        <Text variant="small" color="muted" numberOfLines={2}>
          {last.sender === "agent" ? `${t("support.agent")}: ` : ""}
          {last.body}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, paddingTop: space.s6 },
  list: { gap: space.s3 },
  card: {
    gap: space.s1,
    padding: space.s4,
    borderRadius: radius.rMd,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.8 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space.s3 },
  subject: { flexShrink: 1 },
});
