/**
 * The full-screen offer prompt (docs/RIDER-APP.md §2.3/R5b): a ring
 * counting down, pickup/drop areas and distances, pay, a COD badge, and
 * exactly two actions. Rendered whenever `useCurrentOffer` has data —
 * `app/(app)/(tabs)/index.tsx` is the only mounting point, and it renders
 * this **keyed on `offer.id`** (`<OfferModal key={offer.id} .../>`) so a
 * genuinely new offer remounts a fresh instance.
 *
 * `mapOfferForRider` (R2) doesn't return an `offeredAt` (see the block
 * comment in `src/api/types.ts`), so the countdown ring's start point is
 * "the moment THIS instance of the modal first rendered" — a `useState`
 * LAZY INITIALIZER, which is the one place React tolerates an impure
 * `Date.now()` read during render (it runs exactly once, at mount, by
 * design — see react.dev's own `useState` reference). Keying on `offer.id`
 * is what makes that "once" mean "once per offer" rather than "once ever."
 */
import { useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";

import { colors, space } from "@/theme";
import { useT } from "@/i18n";
import { formatCurrency } from "@/format";
import { isExpired, progressFraction, remainingSeconds } from "@/offers/countdown";
import { useOfferRing } from "@/audio/ring";
import type { DeliveryOfferSummary } from "@/api/types";
import { Button } from "./Button";
import { CountdownRing } from "./CountdownRing";
import { Notice } from "./Notice";
import { Text } from "./Text";

export interface OfferModalProps {
  offer: DeliveryOfferSummary;
  onAccept: () => void;
  onDecline: () => void;
  busy: boolean;
  error: string | null;
}

export function OfferModal({ offer, onAccept, onDecline, busy, error }: OfferModalProps) {
  const { t } = useT();
  const [observedAt] = useState(() => new Date().toISOString());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const expired = isExpired(offer.expiresAt, now);
  const seconds = remainingSeconds(offer.expiresAt, now);
  const progress = progressFraction(observedAt, offer.expiresAt, now);

  useOfferRing(!expired && !busy);

  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent>
      <View style={styles.root}>
        <View style={styles.body}>
          <Text style={styles.eyebrow} color="muted">
            {t("offers.newOrder")}
          </Text>

          <CountdownRing progress={progress} size={128}>
            <Text variant="h2" maxScale={1}>
              {seconds}
            </Text>
            <Text variant="small" color="muted">
              {t("offers.timeLeft")}
            </Text>
          </CountdownRing>

          <View style={styles.card}>
            <Row label={t("offers.pickupFrom")} value={offer.pickupArea} />
            {offer.distanceToPickupKm !== undefined ? (
              <Row label={t("offers.distanceToPickup")} value={`${offer.distanceToPickupKm.toFixed(1)} km`} />
            ) : null}
            <Row label={t("offers.dropAt")} value={offer.dropArea} />
            {offer.routeDistanceKm !== undefined ? (
              <Row label={t("offers.tripDistance")} value={`${offer.routeDistanceKm.toFixed(1)} km`} />
            ) : null}
            <Row label={t("offers.youEarn")} value={offer.pay !== undefined ? formatCurrency(offer.pay) : "—"} emphasis />
            {offer.codAmount !== undefined ? (
              <View style={styles.codBadge}>
                <Text variant="small" color="terracotta">
                  {t("offers.codBadge")} · {formatCurrency(offer.codAmount)}
                </Text>
              </View>
            ) : null}
          </View>

          {expired ? <Notice tone="info">{t("offers.expired")}</Notice> : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
        </View>

        <View style={styles.actions}>
          <Button variant="secondary" onPress={onDecline} disabled={busy} style={styles.flex}>
            {t("offers.decline")}
          </Button>
          <Button
            variant="primary"
            onPress={onAccept}
            disabled={expired || busy}
            busy={busy}
            style={styles.flex}
          >
            {busy ? t("offers.accepting") : t("offers.accept")}
          </Button>
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <View style={styles.row}>
      <Text variant="small" color="muted">
        {label}
      </Text>
      <Text variant={emphasis ? "h3" : "body"} maxScale={1.3}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: space.s5, justifyContent: "space-between" },
  body: { alignItems: "center", gap: space.s5, paddingTop: space.s6 },
  eyebrow: { textTransform: "uppercase", letterSpacing: 1 },
  card: {
    width: "100%",
    gap: space.s3,
    padding: space.s5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  codBadge: {
    alignSelf: "flex-start",
    paddingVertical: space.s1,
    paddingHorizontal: space.s3,
    borderRadius: 999,
    backgroundColor: "#f6e7e0",
  },
  actions: { flexDirection: "row", gap: space.s3 },
  flex: { flex: 1 },
});
