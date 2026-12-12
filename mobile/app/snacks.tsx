/**
 * The snacks menu — browsable, and that is where it stops.
 *
 * **There is no cart here, on any surface.** `snacks.hasCartOnWeb` and
 * `hasCheckoutOnWeb` are both false, and the WhatsApp message **is** the
 * order: the kitchen confirms the final price and the slot back in chat.
 * That is a channel decision, not a missing feature — building a cart
 * here would need a checkout the module deliberately does not have.
 *
 * **The flags are read through the accessors**, never by reaching into
 * `CHANNEL_RULES`. `isChannelEnabled` first, then the rule. That is not
 * hygiene: `enabled` is the odd flag out — every other one describes how
 * a *live* module behaves, and a withdrawn module keeps its rule so the
 * types and the order history referencing it still resolve. Reading
 * `CHANNEL_RULES.snacks.hasCartOnWeb` directly answers the wrong
 * question truthfully. `SnacksClient` did exactly that for its pre-order
 * gate; it now reads the accessor, and a spec scans for the spelling.
 *
 * **Pre-order is separate from checkout on purpose.**
 * `hasPreOrderOnWeb` is true while the other two are false, because
 * scheduling is information rather than a transaction. The chosen slot
 * travels **in the message**, never into an order record — which is what
 * keeps pre-order from quietly reopening the cart question.
 *
 * **The `...OnWeb` names are the web's, and the app inherits its
 * answer.** Nothing on the server supports a snacks cart for either
 * client, so reading these here is the app agreeing with the web rather
 * than the app claiming the flag was written for it. `channel.ts` gets
 * reconciled in A9, where `full-meals`' "app-only" tracking goes too.
 *
 * **A photograph, and an Add button before a stepper.** The row was a
 * name, a price and a −/0/+ on a food menu: no picture at all, and a
 * minus sign offering to take away the nothing you have. Nobody presses
 * "−" first, so it was a control that could only ever be pressed by
 * mistake — the whole row's first press is "I want one". `Add` states
 * that, and the stepper appears once there is a quantity to step.
 *
 * **No claim about rider tracking.** The web's snacks aside says "Full
 * meals & live rider tracking are on the Homekrafted app". Neither is
 * true of what ships: there is no same-day module on the server, and no
 * rider GPS exists on either half of the platform. A9 corrects that copy;
 * this screen does not repeat it.
 */
import { useMemo, useState } from "react";
import { FlatList, Linking, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { getChannelRule, isChannelEnabled } from "@shared/channel";
import { formatCurrency } from "@shared/format";
import { buildWhatsAppLink, HOMEKRAFTED_WHATSAPP_NUMBER } from "@shared/messaging";
import { describeSlot, getScheduleDays } from "@shared/schedule";
import { buildSnackListMessage } from "@shared/snacks/message";
import type { Snack, SnackListItem } from "@shared/types";

import { Button, IconButton, MIN_TAP } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip, ChipGroup } from "@/components/Chip";
import { DietDot } from "@/components/DietDot";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { LocationBar } from "@/location/LocationBar";
import { LocationSheet } from "@/location/LocationSheet";
import { useLocation } from "@/location/LocationContext";
import { reportError } from "@/platform/reporter";
import { useSnacks } from "@/query/catalogue";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

export default function SnacksScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { coords, ready } = useLocation();
  const snacks = useSnacks(coords);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [slotId, setSlotId] = useState<string | null>(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const rule = getChannelRule("snacks");

  /**
   * The clock is read once per render and threaded down.
   *
   * `getScheduleDays` is pure and takes `now` for the web's SSR reason;
   * there is no server render here, and the discipline still buys
   * something — two components deriving "today" independently is how a
   * slot list and its own label disagree. Note it returns **fewer** rows
   * than asked for late in the evening: a day whose windows have all
   * expired is dropped entirely, while a day the kitchen is closed is
   * kept and marked, because a date that just is not there reads as a bug.
   */
  const now = useMemo(() => new Date(), []);
  const days = useMemo(() => getScheduleDays(3, now), [now]);
  const slots = useMemo(
    () =>
      days.flatMap((day) =>
        day.unavailableReason
          ? []
          : day.windows.map((window) => ({
              id: `${day.id}:${window.id}`,
              dayId: day.id,
              windowId: window.id,
              label: `${day.day}, ${window.label}`,
            })),
      ),
    [days],
  );

  const items: SnackListItem[] = useMemo(
    () =>
      (snacks.data ?? [])
        .filter((snack) => (quantities[snack.id] ?? 0) > 0)
        .map((snack) => ({
          snackId: snack.id,
          name: snack.name,
          quantity: quantities[snack.id],
          price: snack.price,
        })),
    [snacks.data, quantities],
  );
  const estimate = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  function change(snack: Snack, delta: number) {
    setSendError(null);
    setQuantities((prev) => {
      const next = Math.max(0, (prev[snack.id] ?? 0) + delta);
      const copy = { ...prev };
      if (next === 0) delete copy[snack.id];
      else copy[snack.id] = next;
      return copy;
    });
  }

  async function send() {
    setSendError(null);
    const chosen = slots.find((slot) => slot.id === slotId);
    // Omitted when nothing was picked — `buildSnackListMessage` then
    // sends no "Requested for" line, which reads as "as soon as you can".
    // A default slot would put a time in the kitchen's chat that nobody
    // asked for, on a module where the message IS the order.
    const requested = chosen ? describeSlot(chosen.dayId, chosen.windowId, now) : undefined;
    const message = buildSnackListMessage(items, estimate, requested);
    const link = buildWhatsAppLink(HOMEKRAFTED_WHATSAPP_NUMBER, message);
    try {
      // No `canOpenURL` gate: on Android it needs a manifest query entry
      // to answer truthfully and answers `false` without one, which would
      // refuse a working handoff. `https://wa.me/...` opens the app when
      // it is installed and the web client when it is not, so the browser
      // is the fallback rather than a failure.
      await Linking.openURL(link);
    } catch (cause) {
      reportError(cause, { where: "snacks.whatsapp" });
      // Names the right party. We could not hand off; that is not a
      // statement about their connection.
      setSendError("We could not open WhatsApp. You can message us on " + HOMEKRAFTED_WHATSAPP_NUMBER + ".");
    }
  }

  // `enabled` first, and it is the flag that decides whether the module
  // is offered at all rather than how it behaves.
  if (!isChannelEnabled("snacks")) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Snacks are not on right now"
          body="The menu is closed. The rest of the catalogue is still here."
          action={{ label: "Browse food", onPress: () => router.push("/(tabs)/food") }}
        />
      </View>
    );
  }

  if (snacks.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void snacks.refetch()}>
          {"We could not load the snacks menu. That is on us."}
        </Notice>
      </View>
    );
  }

  if (!ready || snacks.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="snacks">
          <SkeletonBlock height={72} />
          <SkeletonBlock height={72} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={snacks.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingBottom: dockPad }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text variant="h1">Snacks</Text>
            <Text variant="body" color="muted">
              {"Pick what you want and send the list on WhatsApp — the kitchen confirms the price and the time in chat."}
            </Text>
            <LocationBar onPress={() => setLocationOpen(true)} />
          </View>
        }
        renderItem={({ item }) => {
          const qty = quantities[item.id] ?? 0;
          return (
            <Card style={styles.row}>
              <ImageSlot
                src={item.imageSrc}
                alt={item.name}
                label={item.imagePlaceholder}
                width={72}
                ratio={1}
              />
              <View style={styles.rowText}>
                <View style={styles.rowName}>
                  {/* The veg/non-veg mark. `Snack.diet` is the snack's own
                      answer, and the component draws nothing for one
                      nobody asked — absence is never non-veg. */}
                  <DietDot diet={item.diet} size={12} />
                  <Text variant="cardTitle" numberOfLines={2} style={styles.rowNameText}>
                    {item.name}
                  </Text>
                </View>
                {item.description ? (
                  <Text variant="small" color="muted" numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}
                <Text variant="cardTitle" color="terracotta">
                  {`${formatCurrency(item.price)}${item.distanceLabel ? ` · ${item.distanceLabel}` : ""}`}
                </Text>
              </View>
              {!item.available ? (
                <Text variant="small" color="muted" style={styles.rowAction}>
                  {"Off the menu today"}
                </Text>
              ) : qty === 0 ? (
                /* One press to want one. The stepper only exists once
                   there is a quantity to step. */
                <View style={styles.rowAction}>
                  <Button variant="secondary" onPress={() => change(item, 1)}>
                    Add
                  </Button>
                </View>
              ) : (
                <View style={[styles.stepper, styles.rowAction]}>
                  <IconButton
                    label={qty === 1 ? `Remove ${item.name}` : `One fewer ${item.name}`}
                    onPress={() => change(item, -1)}
                    icon={<Text variant="body">−</Text>}
                  />
                  <Text variant="body" style={styles.qty}>
                    {String(qty)}
                  </Text>
                  <IconButton
                    label={`One more ${item.name}`}
                    onPress={() => change(item, 1)}
                    icon={<Text variant="body">+</Text>}
                  />
                </View>
              )}
            </Card>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="No snacks near you yet"
            body="Kitchens put their own snacks on the menu, and none near you has. Changing your area may find some."
            action={{ label: "Change area", onPress: () => setLocationOpen(true) }}
          />
        }
        ListFooterComponent={
          items.length > 0 ? (
            <View style={styles.summary}>
              <Eyebrow>Your list</Eyebrow>
              {items.map((item) => (
                <Text key={item.snackId} variant="small" color="ink2">
                  {`${item.quantity}× ${item.name}`}
                </Text>
              ))}
              <Text variant="cardTitle">{`Estimated total ${formatCurrency(estimate)}`}</Text>
              <Text variant="small" color="muted">
                {"Final price confirmed in chat."}
              </Text>

              {/* Scheduling is information, not a transaction — which is
                  why this is offered on a module with no checkout at all.
                  The slot rides in the message and never into a record. */}
              {rule.hasPreOrderOnWeb && slots.length > 0 ? (
                <View style={styles.group}>
                  <Eyebrow>When do you want it?</Eyebrow>
                  <ChipGroup label="Pick a slot">
                    {slots.map((slot) => (
                      <Chip
                        key={slot.id}
                        selected={slotId === slot.id}
                        onPress={() => setSlotId(slotId === slot.id ? null : slot.id)}
                      >
                        {slot.label}
                      </Chip>
                    ))}
                  </ChipGroup>
                </View>
              ) : null}

              {sendError ? <Notice tone="danger">{sendError}</Notice> : null}

              <Button variant="primary" onPress={() => void send()}>
                Send list on WhatsApp
              </Button>
            </View>
          ) : null
        }
      />

      <LocationSheet open={locationOpen} onClose={() => setLocationOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: space.s4, gap: space.s3 },
  header: { gap: space.s3, paddingBottom: space.s3 },
  row: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rowText: { flexShrink: 1, flexGrow: 1, gap: 2 },
  rowName: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  rowNameText: { flexShrink: 1 },
  rowAction: { flexShrink: 0 },
  stepper: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  // The floor, not the 24 the digits need — see PurchasePanel: picking it
  // means `a11y-floor.spec.tsx` needs no exception, and an allowlist entry
  // is a claim somebody has to keep true.
  qty: { minWidth: MIN_TAP, textAlign: "center" },
  summary: { gap: space.s3, paddingTop: space.s5 },
  group: { gap: space.s2 },
  gap: { marginTop: space.s3 },
});
