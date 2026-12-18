/**
 * Support — the phone number, and the ticket thread.
 *
 * **Writing back on a `resolved` ticket reopens it**, server-side. "That
 * didn't actually fix it" must not land in a bucket the admin queue
 * treats as done — which is what the "waiting on us" count depends on.
 *
 * **A failed read is a Notice with Try again, never the empty state.** A
 * screen saying "no tickets" over an open complaint is the wrong answer
 * to give somebody who is already unhappy.
 *
 * **The phone number is static copy**, imported directly rather than
 * fetched. It used to live in `lib/data/`, which does not ship here.
 */
import { useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { addSupportMessage, createSupportTicket, getSupportTickets } from "@shared/api/support";
import { formatDate } from "@shared/format";
import { SUPPORT_HOURS, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_TEL } from "@shared/support/contact";
import type { SupportTicket } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Badge } from "@/components/Chip";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";
import { useQuery } from "@tanstack/react-query";

/** Enough to act on. The server refuses shorter, and saying so up front beats a 400. */
const MIN_MESSAGE = 10;

export default function SupportScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const tickets = useQuery({
    queryKey: ["support", "tickets"],
    queryFn: getSupportTickets,
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");

  async function raise() {
    if (subject.trim().length === 0 || message.trim().length < MIN_MESSAGE) {
      setShowErrors(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createSupportTicket({
        subject: subject.trim(),
        // `chat` — the same value the web's ticket form sends. The
        // union is `chat | call | email` and adding an `app` member is a
        // server contract change, not a client convenience; a ticket
        // raised here is the same object an agent answers either way.
        channel: "chat",
        message: message.trim(),
        orderRef: orderRef.trim() || undefined,
      });
      setSubject("");
      setMessage("");
      setOrderRef("");
      setShowErrors(false);
      setSent(true);
      await tickets.refetch();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We couldn't raise that. Nothing was sent — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function send(ticket: SupportTicket) {
    if (reply.trim().length < MIN_MESSAGE) {
      setShowErrors(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addSupportMessage(ticket.id, reply.trim());
      setReply("");
      setReplyTo(null);
      await tickets.refetch();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We couldn't send that. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const rows = tickets.data ?? [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <PageHeader
          eyebrow="Support"
          title="Get help"
          lead={"A person reads every ticket. If it is urgent, call — that is faster."}
        />
      </View>

      <Card style={styles.section}>
        <Eyebrow>Call us</Eyebrow>
        <Text variant="h3">{SUPPORT_PHONE_DISPLAY}</Text>
        <Text variant="small" color="muted">
          {SUPPORT_HOURS}
        </Text>
        <Button
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE_TEL}`)}
        >
          Call support
        </Button>
      </Card>

      {!user ? (
        <Card style={styles.section}>
          <Eyebrow>Raise a ticket</Eyebrow>
          <Text variant="body" color="muted">
            {"Sign in to raise a ticket, so we can see your orders and reply to you here."}
          </Text>
          <Button variant="secondary" onPress={() => router.push("/login")}>
            Sign in
          </Button>
        </Card>
      ) : (
        <Card style={styles.section}>
          <Eyebrow>Raise a ticket</Eyebrow>
          <Field
            label="What is it about?"
            value={subject}
            onChangeText={(text) => {
              setSubject(text);
              setSent(false);
            }}
            example="Issue with my recent order"
            error={showErrors && subject.trim().length === 0 ? "A few words will do." : null}
          />
          <Field
            label="Order number"
            value={orderRef}
            onChangeText={setOrderRef}
            autoCapitalize="characters"
            help="Optional, but it saves a round trip."
          />
          <Field
            label="What happened?"
            value={message}
            onChangeText={(text) => {
              setMessage(text);
              setSent(false);
            }}
            multiline
            numberOfLines={4}
            maxLength={2000}
            error={
              showErrors && message.trim().length < MIN_MESSAGE
                ? "A sentence or two — the more specific, the faster we can sort it."
                : null
            }
          />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {sent ? (
            <Notice tone="success">
              {"Raised. A person reads it and replies here — you will get a notification."}
            </Notice>
          ) : null}
          <Button onPress={() => void raise()} disabled={busy}>
            {busy ? "Sending…" : "Raise ticket"}
          </Button>
        </Card>
      )}

      {user ? (
        <View style={styles.section}>
          <Eyebrow>Your tickets</Eyebrow>
          {tickets.isPending ? (
            <Skeleton surface="support" own="your tickets">
              <SkeletonBlock height={100} />
            </Skeleton>
          ) : tickets.isError ? (
            <Notice tone="danger" onRetry={() => void tickets.refetch()}>
              {"We could not load your tickets. That is on us — none of them has been closed."}
            </Notice>
          ) : rows.length === 0 ? (
            <Card style={styles.empty}>
              <Text variant="body" color="muted">
                {"Nothing open. Anything you raise turns up here with our reply."}
              </Text>
            </Card>
          ) : (
            rows.map((ticket) => (
              <Card key={ticket.id} style={styles.ticket}>
                <View style={styles.ticketHead}>
                  <Text variant="cardTitle" style={styles.ticketTitle}>
                    {ticket.subject}
                  </Text>
                  <Badge>{ticket.status}</Badge>
                </View>
                <Text variant="small" color="muted">
                  {formatDate(ticket.updatedAt)}
                </Text>

                {ticket.messages.map((entry) => (
                  <View
                    key={entry.id}
                    style={[styles.message, entry.sender === "user" && styles.messageMine]}
                  >
                    <Text variant="small" color="ink2">
                      {entry.sender === "user" ? "You" : "Homekrafted"}
                    </Text>
                    <Text variant="body">{entry.body}</Text>
                  </View>
                ))}

                {replyTo === ticket.id ? (
                  <View style={styles.replyBlock}>
                    <Field
                      label="Your reply"
                      value={reply}
                      onChangeText={setReply}
                      multiline
                      numberOfLines={3}
                      maxLength={2000}
                      help={
                        ticket.status === "resolved"
                          ? "Replying reopens this ticket, so it goes back in front of a person."
                          : undefined
                      }
                      error={
                        showErrors && reply.trim().length < MIN_MESSAGE
                          ? "A little more than that."
                          : null
                      }
                    />
                    <View style={styles.actions}>
                      <Button onPress={() => void send(ticket)} disabled={busy}>
                        {busy ? "Sending…" : "Send"}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onPress={() => {
                          setReplyTo(null);
                          setReply("");
                        }}
                      >
                        Never mind
                      </Button>
                    </View>
                  </View>
                ) : (
                  <Button
                    variant="secondary"
                    onPress={() => {
                      setReplyTo(ticket.id);
                      setReply("");
                      setShowErrors(false);
                    }}
                  >
                    {ticket.status === "resolved" ? "This didn't fix it" : "Reply"}
                  </Button>
                )}
              </Card>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  header: { gap: space.s1 },
  section: { gap: space.s3 },
  ticket: { gap: space.s2 },
  ticketHead: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  ticketTitle: { flex: 1 },
  message: {
    gap: 2,
    padding: space.s3,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  messageMine: { backgroundColor: colors.pineTint, borderColor: colors.pineTint },
  replyBlock: { gap: space.s2 },
  actions: { flexDirection: "row", gap: space.s2 },
  empty: { gap: space.s2 },
});
