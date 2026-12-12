/**
 * Your meal plans — one prepaid run of meals per row.
 *
 * **A failed read is never "you don't have a meal plan yet."** These are
 * meals somebody has already paid for; the empty state standing in for an
 * error, on money, is the exact shape the web carried until 2026-09-06.
 *
 * **Cancel moves no money, and the screen says so before the button**
 * (M19). It is an inline two-step in our own type, never an
 * `Alert.alert` — an OS dialog reads as the platform's decision rather
 * than ours, and on a phone it blocks the JS thread as well.
 *
 * **A skipped meal is owed, not lost.** The cycle grows a day at the far
 * end, so the copy never says "you have lost" anything.
 *
 * **`pricePerMeal` is the snapshot** taken when they subscribed, never
 * the plan's price today — showing today's price would quietly change
 * what somebody agreed to.
 *
 * **`locked` comes from the server**, never from this device's clock:
 * deriving a cutoff in the browser is the React #418 trap, and here it
 * would tell somebody they can still skip a meal the kitchen has already
 * started.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { getMySubscription } from "@shared/api/meals";
import { formatCurrency, formatDate } from "@shared/format";
import type { MealDelivery, MealDeliveryStatus, MealSubscription } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Badge } from "@/components/Chip";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { useMealSubscriptions, useSubscriptionAction } from "@/query/profile";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

const DELIVERY_STATUS_COPY: Record<MealDeliveryStatus, string> = {
  scheduled: "Scheduled",
  skipped: "You skipped this",
  unavailable: "The kitchen couldn't make this",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/** Said when the server sent no `reason` of its own. Never invented over one it did send. */
const DELIVERY_STATUS_NOTE: Record<MealDeliveryStatus, string> = {
  scheduled: "",
  skipped: "It is owed to you — the cycle runs a day longer.",
  unavailable: "It is owed to you — the cycle runs a day longer.",
  delivered: "",
  cancelled: "",
};

export default function SubscriptionsScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const subscriptions = useMealSubscriptions(Boolean(user));
  const action = useSubscriptionAction();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deliveriesById, setDeliveriesById] = useState<Record<string, MealDelivery[]>>({});
  const [deliveriesFailed, setDeliveriesFailed] = useState<Record<string, boolean>>({});
  const [confirmingCancel, setConfirmingCancel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to see your meal plans"
          body="A meal plan is a prepaid run of meals from one kitchen, and it lives with your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (subscriptions.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="subscriptions" own="your meal plans">
          <SkeletonBlock height={150} />
          <SkeletonBlock height={150} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (subscriptions.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void subscriptions.refetch()}>
          {"We could not load your meal plans. That is on us, not your connection — any meals you have paid for are still owed to you."}
        </Notice>
      </View>
    );
  }

  async function toggleExpanded(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (deliveriesById[id]) return;
    setDeliveriesFailed((current) => ({ ...current, [id]: false }));
    try {
      // The list endpoint carries no deliveries — only the detail call
      // does, so opening a plan costs one request and closing it costs
      // none.
      const detail = await getMySubscription(id);
      if (detail?.deliveries) {
        setDeliveriesById((current) => ({ ...current, [id]: detail.deliveries ?? [] }));
      } else {
        setDeliveriesFailed((current) => ({ ...current, [id]: true }));
      }
    } catch {
      // An expanded row that draws nothing reads as "this plan has no
      // meals", over meals somebody paid for.
      setDeliveriesFailed((current) => ({ ...current, [id]: true }));
    }
  }

  async function run(id: string, kind: "pause" | "resume" | "cancel") {
    setBusyId(id);
    setError(null);
    try {
      await action.mutateAsync({ id, action: kind });
      setConfirmingCancel(null);
      // The deliveries we are holding are stale — pausing and cancelling
      // both rewrite them server-side.
      setDeliveriesById((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not change that plan. Nothing has moved — try again."));
    } finally {
      setBusyId(null);
    }
  }

  const rows = subscriptions.data ?? [];

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={rows}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <PageHeader
            eyebrow="Account"
            title="Meal plans"
            lead={"Each one is a run of meals you have already paid for. Skip a day and it is added to the end."}
          />
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </View>
      }
      ListEmptyComponent={
        <Card style={styles.empty}>
          <Text variant="h3">You don&rsquo;t have a meal plan yet</Text>
          <Text variant="body" color="muted">
            {"A plan is a week or a month of lunches or dinners from one kitchen, paid for in one go."}
          </Text>
          <Button variant="secondary" onPress={() => router.push("/(tabs)/food")}>
            See meal plans
          </Button>
        </Card>
      }
      renderItem={({ item }: { item: MealSubscription }) => {
        const open = expandedId === item.id;
        const busy = busyId === item.id;
        const deliveries = deliveriesById[item.id];
        return (
          <Card style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.cardTitleBlock}>
                <Text variant="cardTitle">{item.plan?.name ?? "Meal plan"}</Text>
                <Text variant="small" color="muted">
                  {item.vendorName ?? ""}
                </Text>
              </View>
              <Badge>{item.status}</Badge>
            </View>

            <Text variant="body" color="muted">
              {`${item.bracketLabel} · ${formatDate(item.startDate)} to ${formatDate(item.endDate)}`}
            </Text>
            <Text variant="body">
              {`${item.mealsRemaining} of ${item.mealsTotal} meals left · ${formatCurrency(item.pricePerMeal)} a meal`}
            </Text>

            {item.status !== "cancelled" && item.status !== "expired" ? (
              <View style={styles.actions}>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void run(item.id, item.status === "paused" ? "resume" : "pause")}
                >
                  {item.status === "paused" ? "Resume" : "Pause"}
                </Button>
                <Button variant="secondary" disabled={busy} onPress={() => void toggleExpanded(item.id)}>
                  {open ? "Hide meals" : "See every meal"}
                </Button>
              </View>
            ) : null}

            {item.status === "paused" ? (
              <Text variant="small" color="muted">
                {"Paused plans keep their seat with the kitchen. Nothing is lost."}
              </Text>
            ) : null}

            {/* The inline two-step. The sentence saying what the button
                does comes before the button, never after. */}
            {item.status !== "cancelled" && item.status !== "expired" ? (
              confirmingCancel === item.id ? (
                <View style={styles.confirm}>
                  <Text variant="body">
                    {`Cancel this plan? You have ${item.mealsRemaining} ${item.mealsRemaining === 1 ? "meal" : "meals"} left. Cancelling does not refund them automatically — a person has to look at it, so message support if you need the money back.`}
                  </Text>
                  <View style={styles.actions}>
                    <Button variant="danger" disabled={busy} onPress={() => void run(item.id, "cancel")}>
                      {busy ? "Cancelling…" : "Yes, cancel it"}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onPress={() => setConfirmingCancel(null)}
                    >
                      Keep it
                    </Button>
                  </View>
                </View>
              ) : (
                <Button variant="ghost" disabled={busy} onPress={() => setConfirmingCancel(item.id)}>
                  Cancel plan
                </Button>
              )
            ) : null}

            {open && deliveriesFailed[item.id] ? (
              <Notice tone="danger" onRetry={() => void toggleExpanded(item.id)}>
                {"We couldn't load the meals on this plan just now. That is on us — every meal you have paid for is still owed to you."}
              </Notice>
            ) : null}

            {open && deliveries ? (
              <View style={styles.deliveries}>
                {deliveries.map((delivery) => (
                  <View key={delivery.id} style={styles.delivery}>
                    <Text variant="body">
                      {`${formatDate(delivery.scheduledFor)} · ${delivery.bracketLabel}`}
                    </Text>
                    <Text variant="small" color="muted">
                      {DELIVERY_STATUS_COPY[delivery.status]}
                    </Text>
                    {delivery.dish && delivery.status === "scheduled" ? (
                      <Text variant="small">{delivery.dish}</Text>
                    ) : null}
                    {/* The server has always sent a `reason` and the web
                        rendered none of it, so a buyer saw a status and no
                        explanation for a meal they had paid for. */}
                    {delivery.status !== "scheduled" && delivery.status !== "delivered" ? (
                      <Text variant="small" color="muted">
                        {delivery.reason ?? DELIVERY_STATUS_NOTE[delivery.status]}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { gap: space.s1, marginBottom: space.s2 },
  card: { gap: space.s2 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  cardTitleBlock: { flex: 1, gap: 2 },
  actions: { flexDirection: "row", gap: space.s2 },
  confirm: {
    gap: space.s2,
    padding: space.s3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  deliveries: {
    gap: space.s2,
    paddingTop: space.s2,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  delivery: { gap: 2 },
  empty: { gap: space.s2, alignItems: "flex-start" },
  gap: { marginTop: space.s3 },
});
