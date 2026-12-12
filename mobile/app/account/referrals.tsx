/**
 * Referrals and loyalty.
 *
 * **This screen moves no money.** The web carried an "Apply referral
 * credit (demo)" button that credited ₹250 of real wallet money on click,
 * gated on nothing but a `Referral` row existing — a shopper granting
 * themselves a credit. It is gone there and was never built here. The
 * reward lands the way the copy says: the friend joins, their first order
 * is delivered, and `ReferralsService.applyCredit` posts it.
 *
 * **An unread code is not an empty one.** A failed read used to leave
 * `code` at `""`, which builds `…/join?ref=` and "use my code  and we
 * both get ₹250" — an invite somebody would actually send. Share is
 * disabled and says why.
 *
 * **A failed loyalty read is never the empty ladder.** A tier ladder with
 * nothing marked on it reads as "you have earned nothing", which is a
 * claim about somebody's record we cannot make.
 *
 * The ladder, the reward rate and the four steps are **static copy**
 * imported directly — not queries, and not from `lib/data`, which does
 * not ship to a phone.
 */
import { Share, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";

import { formatCurrency, formatDate } from "@shared/format";
import {
  LOYALTY_TIERS,
  REFERRAL_REWARD_AMOUNT,
  referralHowItWorks,
} from "@shared/referrals/loyalty-copy";
import type { ReferralStatus } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { Badge } from "@/components/Chip";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { useLoyaltyAccount, useReferralCode, useReferrals } from "@/query/profile";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

const STATUS_LABEL: Record<ReferralStatus, string> = {
  pending: "Invited",
  joined: "Signed up",
  rewarded: "Credited",
};

export default function ReferralsScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const codeQuery = useReferralCode(signedIn);
  const referrals = useReferrals(signedIn);
  const loyalty = useLoyaltyAccount(signedIn);

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to invite a friend"
          body={`You both get ${formatCurrency(REFERRAL_REWARD_AMOUNT)} in your wallet once their first order arrives.`}
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (codeQuery.isPending && loyalty.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="referrals" own="your invites">
          <SkeletonBlock height={120} />
          <SkeletonBlock height={140} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  const code = codeQuery.data ?? "";
  const codeUnknown = codeQuery.isError || code.length === 0;
  const shareUrl = `https://homekrafted.in/join?ref=${code}`;
  const shareText = `Join me on Homekrafted — use my code ${code} and we both get ${formatCurrency(REFERRAL_REWARD_AMOUNT)} to our wallet.`;

  const account = loyalty.data;
  const tierIndex = account ? LOYALTY_TIERS.findIndex((t) => t.tier === account.tier) : -1;
  const currentTier = tierIndex >= 0 ? LOYALTY_TIERS[tierIndex] : undefined;
  const nextTier = tierIndex >= 0 ? LOYALTY_TIERS[tierIndex + 1] : undefined;

  const rows = referrals.data ?? [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <PageHeader
          eyebrow="Account"
          title="Referrals &amp; loyalty"
          lead={"Invite friends, earn wallet credit, and climb the loyalty tiers."}
        />
      </View>

      <Card style={styles.section}>
        <Eyebrow>Your referral code</Eyebrow>
        <Text variant="h2">{codeUnknown ? "—" : code}</Text>
        <View style={styles.actions}>
          <Button
            variant="secondary"
            disabled={codeUnknown}
            onPress={() => void Clipboard.setStringAsync(code)}
          >
            Copy code
          </Button>
          <Button
            variant="secondary"
            disabled={codeUnknown}
            onPress={() => void Share.share({ message: `${shareText} ${shareUrl}` })}
          >
            Share
          </Button>
        </View>
        {codeUnknown ? (
          <Notice tone="danger" onRetry={() => void codeQuery.refetch()}>
            {"We couldn't read your referral code just now, so there is nothing to share yet. That is on us — your code hasn't changed."}
          </Notice>
        ) : (
          <Text variant="small" color="muted">
            {`Invite a friend — you both get ${formatCurrency(REFERRAL_REWARD_AMOUNT)} to your wallet once they join and their first order is delivered.`}
          </Text>
        )}
      </Card>

      <View style={styles.section}>
        <Eyebrow>Your invites</Eyebrow>
        {referrals.isError ? (
          <Notice tone="danger" onRetry={() => void referrals.refetch()}>
            {"We could not load your invites. That is on us — every one of them still counts."}
          </Notice>
        ) : rows.length === 0 ? (
          <Card style={styles.empty}>
            <Text variant="body" color="muted">
              {"No invites yet. Share your code and they turn up here as your friends sign up."}
            </Text>
          </Card>
        ) : (
          rows.map((referral) => (
            <Card key={referral.id} style={styles.row}>
              <View style={styles.rowBody}>
                <Text variant="cardTitle">{referral.refereeName ?? "Invite link"}</Text>
                <Text variant="small" color="muted">
                  {formatDate(referral.createdAt)}
                </Text>
              </View>
              {referral.status === "rewarded" && referral.rewardAmount ? (
                <Text variant="body">+{formatCurrency(referral.rewardAmount)}</Text>
              ) : null}
              <Badge>{STATUS_LABEL[referral.status]}</Badge>
            </Card>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Eyebrow>Loyalty</Eyebrow>
        {loyalty.isError || !account ? (
          <Notice tone="danger" onRetry={() => void loyalty.refetch()}>
            {"We could not load your loyalty account. That is on us — every point you have earned is still there."}
          </Notice>
        ) : (
          <Card style={styles.loyaltyCard}>
            <View style={styles.loyaltyHead}>
              <Badge>{currentTier?.label ?? account.tier}</Badge>
              <View style={styles.points}>
                <Text variant="body">
                  {`${account.points.toLocaleString("en-IN")} pts available`}
                </Text>
                <Text variant="small" color="muted">
                  {`${account.lifetimePoints.toLocaleString("en-IN")} lifetime points`}
                </Text>
              </View>
            </View>
            {nextTier ? (
              <Text variant="small" color="muted">
                {`${(nextTier.threshold - account.lifetimePoints).toLocaleString("en-IN")} pts to ${nextTier.label}`}
              </Text>
            ) : (
              <Text variant="small" color="muted">
                {"You are on the top tier."}
              </Text>
            )}
            {LOYALTY_TIERS.map((tier) => (
              <View
                key={tier.tier}
                style={[styles.tier, tier.tier === account.tier && styles.tierCurrent]}
              >
                <Text variant="cardTitle">{tier.label}</Text>
                <Text variant="small" color="muted">
                  {tier.perk}
                </Text>
              </View>
            ))}
          </Card>
        )}
      </View>

      <Card style={styles.section}>
        <Eyebrow>How it works</Eyebrow>
        {referralHowItWorks.map((step, index) => (
          <View key={step.title} style={styles.step}>
            <Text variant="cardTitle">{`${index + 1}. ${step.title}`}</Text>
            <Text variant="body" color="muted">
              {step.description}
            </Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s5, paddingBottom: space.s8 },
  header: { gap: space.s1 },
  section: { gap: space.s2 },
  actions: { flexDirection: "row", gap: space.s2 },
  row: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rowBody: { flex: 1, gap: 2 },
  loyaltyCard: { gap: space.s3 },
  loyaltyHead: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  points: { flex: 1, gap: 2 },
  tier: {
    gap: 2,
    paddingTop: space.s2,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tierCurrent: { borderTopColor: colors.pine },
  step: { gap: 2 },
  empty: { gap: space.s2 },
  gap: { marginTop: space.s3 },
});
