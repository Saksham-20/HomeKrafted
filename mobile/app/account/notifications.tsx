/**
 * What we may send you, and what we already have.
 *
 * **A row of channel chips per category, not four switches.** Seven
 * categories times four channels is twenty-eight switches in one column,
 * and a wall of identical toggles is unreadable however correct each one
 * is: nothing tells you at a glance which categories you are actually
 * reachable on. As chips the answer is the shape of the row — filled is
 * on — and the same screen is four cards shorter. A switch is the right
 * control for one setting with a sentence beside it; it is the wrong one
 * for a grid.
 *
 * **Nothing moves until the server agrees.** The web flipped
 * optimistically and put it back on failure; on a screen whose whole
 * job is "what may we send you", a control showing something the server
 * never accepted is the UI stating the opposite of the truth. A phone
 * loses its connection often enough that this is regular, not rare.
 *
 * **Every channel is here because the map is total.** `CHANNEL_LABEL` is
 * a `Record<NotificationChannel, string>`, so adding `push` to the union
 * (plan A7) fails this build rather than silently shipping a screen with
 * no switch for a preference that applies to real messages.
 *
 * **Laundry is withdrawn (M19) and its row only appears for an account
 * that has one.** Somebody who booked before the withdrawal keeps the
 * ability to turn those messages off; nobody else is offered controls for
 * a service they cannot book.
 *
 * **A failed read is a Notice with Try again, never the empty state.**
 * "Nothing to see here" over a screen deciding what reaches somebody is
 * the wrong answer.
 */
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { formatDate } from "@shared/format";
import type { NotificationCategory, NotificationChannel } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Card } from "@/components/Card";
import { Chip, ChipGroup } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { Check } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { HIT_SLOP_TAP_TARGET } from "@/components/tap-target";
import {
  useNotificationPreferences,
  useNotifications,
  useSetNotificationRead,
  useUpdateNotificationPreference,
} from "@/query/profile";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  order: "Orders",
  laundry: "Laundry",
  snacks: "Snacks",
  wallet: "Wallet",
  meals: "Meal plans",
  promo: "Promotions",
  account: "Account & security",
};

/** Total over the union on purpose — see the file header. */
const CHANNEL_LABEL: Record<NotificationChannel, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  email: "Email",
  inapp: "In-app",
};

/** `Object.keys` order is not a contract, so the display order is stated. */
const CHANNEL_ORDER: NotificationChannel[] = ["sms", "whatsapp", "email", "inapp"];

export default function NotificationsScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const preferences = useNotificationPreferences(signedIn);
  const inbox = useNotifications(signedIn);
  const updatePreference = useUpdateNotificationPreference();
  const markRead = useSetNotificationRead();

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to manage notifications"
          body="How we reach you about your orders is part of your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (preferences.isPending && inbox.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="notifications" own="your notification settings">
          <SkeletonBlock height={140} />
          <SkeletonBlock height={90} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  const rows = preferences.data ?? [];
  const messages = inbox.data ?? [];
  const hasLaundryHistory = messages.some((message) => message.category === "laundry");
  const visible = rows.filter((pref) => pref.category !== "laundry" || hasLaundryHistory);

  const saveError = updatePreference.isError
    ? apiErrorMessage(
        updatePreference.error,
        "We couldn't save that. Nothing has changed — try again.",
      )
    : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <PageHeader
          eyebrow="Account"
          title="Notifications"
          lead={"Choose how we reach you, and catch up on what we've sent."}
        />
      </View>

      <View style={styles.section}>
        <Eyebrow>How we reach you</Eyebrow>
        {preferences.isError ? (
          <Notice tone="danger" onRetry={() => void preferences.refetch()}>
            {"We could not load your notification settings. That is on us — they are unchanged."}
          </Notice>
        ) : (
          <>
            {saveError ? <Notice tone="danger">{saveError}</Notice> : null}
            {visible.map((pref) => {
              const on = CHANNEL_ORDER.filter((channel) => pref[channel]);
              const savingFor =
                updatePreference.isPending ? updatePreference.variables?.category : undefined;
              return (
              <Card key={pref.category} style={styles.prefCard}>
                <Text variant="cardTitle">{CATEGORY_LABEL[pref.category]}</Text>
                {pref.category === "promo" ? (
                  <Text variant="small" color="muted">
                    {"Offers and news. Off unless you turn it on — a blocked sender costs every future order update too."}
                  </Text>
                ) : null}
                {/*
                  A toolbar of pressed-state chips, which is the multi-select
                  vocabulary — never a tablist (a tablist may hold only
                  tabs, and axe calls that critical), and never a segmented
                  control, which would say these four are alternatives when
                  every combination is legal.
                */}
                <ChipGroup label={`How we reach you about ${CATEGORY_LABEL[pref.category].toLowerCase()}`}>
                  {CHANNEL_ORDER.map((channel) => (
                    <Chip
                      key={channel}
                      selected={pref[channel]}
                      disabled={updatePreference.isPending}
                      /* The tick is what makes "on" unambiguous at chip
                         size, where fill alone is read as emphasis. */
                      icon={
                        pref[channel] ? (
                          <Check size={14} color={colors.onPine} strokeWidth={2.5} />
                        ) : undefined
                      }
                      onPress={() =>
                        updatePreference.mutate({
                          category: pref.category,
                          channel,
                          value: !pref[channel],
                        })
                      }
                    >
                      {CHANNEL_LABEL[channel]}
                    </Chip>
                  ))}
                </ChipGroup>
                {savingFor === pref.category ? (
                  <Text variant="small" color="muted">
                    Saving…
                  </Text>
                ) : (
                  /*
                    The row on its own does not say what "on" means, and
                    "no channels" is a real, choosable state that reads as
                    a bug without a sentence. Reserved space either way so
                    nothing jumps while a save is in flight.
                  */
                  <Text variant="small" color="muted">
                    {on.length === 0
                      ? "We will not message you about these."
                      : `On: ${on.map((channel) => CHANNEL_LABEL[channel]).join(", ")}.`}
                  </Text>
                )}
              </Card>
              );
            })}
          </>
        )}
      </View>

      <View style={styles.section}>
        <Eyebrow>Recent</Eyebrow>
        {inbox.isError ? (
          <Notice tone="danger" onRetry={() => void inbox.refetch()}>
            {"We could not load your messages. That is on us — nothing has been deleted."}
          </Notice>
        ) : messages.length === 0 ? (
          <Card style={styles.empty}>
            <Text variant="body" color="muted">
              {"Nothing yet. Order updates turn up here as they happen."}
            </Text>
          </Card>
        ) : (
          messages.map((message) => (
            <Card key={message.id} style={styles.messageCard}>
              <View style={styles.messageHead}>
                <Text variant="cardTitle">{message.title}</Text>
                {!message.read ? <View style={styles.unreadDot} accessibilityLabel="Unread" /> : null}
              </View>
              <Text variant="body" color="muted">
                {message.body}
              </Text>
              <View style={styles.messageFoot}>
                <Text variant="small" color="muted">
                  {formatDate(message.createdAt)}
                </Text>
                {/*
                  A 20pt line of text is not a tap target. `hitSlop`
                  rather than a taller box — the row is a message and a
                  44pt-high link inside it would push the message's own
                  copy around — and it declares that with the testID the
                  sweep reads, so the claim is on the control rather than
                  in somebody's memory. See `components/tap-target`.
                */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={message.read ? "Mark unread" : "Mark read"}
                  testID={HIT_SLOP_TAP_TARGET}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  onPress={() => markRead.mutate({ id: message.id, read: !message.read })}
                >
                  <Text variant="small">
                    {message.read ? "Mark unread" : "Mark read"}
                  </Text>
                </Pressable>
              </View>
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s5, paddingBottom: space.s8 },
  header: { gap: space.s1 },
  section: { gap: space.s2 },
  prefCard: { gap: space.s2 },
  messageCard: { gap: space.s2 },
  messageHead: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  messageFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.terracotta },
  empty: { gap: space.s2 },
  gap: { marginTop: space.s3 },
});
