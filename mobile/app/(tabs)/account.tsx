/**
 * Account — the index of everything that is the signed-in person's own.
 *
 * **It is a list of links, and every row goes somewhere real.** A row for
 * a screen that does not exist yet is the shape of the "Make it a gift"
 * defect: something that looks like a control and does nothing. A5 built
 * orders, the wallet, addresses, profile, wishlist, following, reviews,
 * notifications, referrals, meal plans and support, so those are rows.
 * Kitchen mode is A6 and is not one yet.
 *
 * **The wallet figure is "—" when we could not read it, never ₹0.** A
 * balance nobody checked rendered as a real number is the one mistake a
 * money surface must not make.
 *
 * **Signed out is a supported state, not a wall.** Browsing is complete
 * without an account — auth is asked for at the point of a write — so
 * this offers the door rather than blocking one.
 */
import { Linking, StyleSheet, View, ScrollView } from "react-native";
import { router } from "expo-router";

import { formatCurrency } from "@shared/format";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Text } from "@/components/Text";
import { useWalletBalance } from "@/query/account";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";
import { WEB_ORIGIN } from "@/platform/env";
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Heart,
  LifeBuoy,
  MapPin2,
  Star,
  ShieldCheck,
  Ticket,
  Truck,
  User,
  UtensilsCrossed,
} from "@/components/icons";
import { LinkList, LinkRow } from "@/components/LinkList";
import { PageHeader } from "@/components/PageHeader";

export default function AccountTab() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user, role, signOut } = useAuth();
  const wallet = useWalletBalance(Boolean(user));

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to Homekrafted"
          body="Your cart, your addresses, your wallet and your orders live with your account — on every device you sign in on."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
        {/* Help is reachable without an account. Somebody whose order
            went wrong and who cannot get back in is exactly the person
            who needs the phone number. */}
        <Button variant="secondary" onPress={() => router.push("/account/support")}>
          Get help
        </Button>
        {/* The stores want the privacy policy reachable before sign-up too. */}
        <Button
          variant="secondary"
          onPress={() => void Linking.openURL(`${WEB_ORIGIN}/privacy`)}
        >
          Privacy policy
        </Button>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <PageHeader
        eyebrow="Account"
        title={user.name || "Your account"}
        /* Whichever of the two the account actually has. Both are unique
           server-side and either may be absent — a phone-only account is
           the normal case here. */
        lead={user.phone || user.email || undefined}
      />

      {/*
        The wallet card is pressable as a whole, which is what the figure
        on it invites. It used to carry a centred "Open your wallet"
        button under the balance, and on a white card a secondary button
        is a white box — so it read as a stray green sentence.
      */}
      <Card style={styles.section} onPress={() => router.push("/wallet")} label="Open your wallet">
        <Eyebrow>Wallet</Eyebrow>
        <View style={styles.walletRow}>
          <Text variant="h2">
            {/* No balance yet is not ₹0 — it is "we have not read it".
                Rendering zero would be a number nobody checked. */}
            {wallet.data ? formatCurrency(wallet.data.balance) : "—"}
          </Text>
          <ChevronRight size={20} color={colors.muted} strokeWidth={1.8} />
        </View>
      </Card>

      {/* HomeKrafter / Chef Mode Portal Entry */}
      {role === "seller" ? (
        <Card
          style={[styles.section, styles.chefCard]}
          onPress={() => router.push("/seller" as never)}
          label="Enter HomeKrafter Kitchen Portal"
        >
          <View style={styles.chefHeader}>
            <View style={styles.chefBadge}>
              <UtensilsCrossed size={16} color={colors.pine} strokeWidth={2} />
              <Eyebrow color="terracotta">HomeKrafter Portal</Eyebrow>
            </View>
            <Text variant="small" color="pine">{"🟢 Live"}</Text>
          </View>
          <Text variant="cardTitle">HomeKrafter mode</Text>
          <Text variant="small" color="muted">
            {"Manage incoming orders, what's in stock, and your earnings."}
          </Text>
          <View style={styles.walletRow}>
            <Text variant="small" color="pine">{"Open Kitchen Dashboard →"}</Text>
            <ChevronRight size={18} color={colors.pine} strokeWidth={1.8} />
          </View>
        </Card>
      ) : (
        <Card style={styles.section}>
          <Eyebrow>HomeKrafter</Eyebrow>
          <LinkList>
            <LinkRow
              first
              label="Cook & sell on HomeKrafted"
              icon={<UtensilsCrossed size={18} color={colors.ink2} strokeWidth={1.7} />}
              onPress={() => router.push("/seller" as never)}
            />
          </LinkList>
        </Card>
      )}

      {/*
        Rows, not buttons. Fourteen `secondary` buttons on white cards
        rendered as fourteen centred green words down the middle of the
        screen — see `components/LinkList`.
      */}
      <Card style={styles.section}>
        <Eyebrow>Orders &amp; delivery</Eyebrow>
        <LinkList>
          <LinkRow
            first
            label="Address book"
            icon={<MapPin2 size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/addresses")}
          />
          <LinkRow
            label="Meal plans"
            icon={<CalendarDays size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/subscriptions")}
          />
        </LinkList>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Saved</Eyebrow>
        <LinkList>
          <LinkRow
            first
            label="Wishlist"
            icon={<Heart size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/wishlist")}
          />
          <LinkRow
            label="Kitchens you follow"
            icon={<UtensilsCrossed size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/following")}
          />
          <LinkRow
            label="Your reviews"
            icon={<Star size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/reviews")}
          />
        </LinkList>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>You</Eyebrow>
        <LinkList>
          <LinkRow
            first
            label="Your profile"
            icon={<User size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/profile")}
          />
          <LinkRow
            label="Notifications"
            icon={<Bell size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/notifications")}
          />
          <LinkRow
            label="Referrals &amp; loyalty"
            icon={<Ticket size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/referrals")}
          />
        </LinkList>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Help</Eyebrow>
        <LinkList>
          <LinkRow
            first
            label="Get help"
            icon={<LifeBuoy size={18} color={colors.ink2} strokeWidth={1.7} />}
            onPress={() => router.push("/account/support")}
          />
          {POLICIES.map(({ label, path, Icon }) => (
            <LinkRow
              key={path}
              label={label}
              icon={<Icon size={18} color={colors.ink2} strokeWidth={1.7} />}
              onPress={() => void Linking.openURL(`${WEB_ORIGIN}${path}`)}
            />
          ))}
        </LinkList>
      </Card>

      <Button variant="secondary" onPress={() => void signOut()}>
        Sign out
      </Button>

    </ScrollView>
  );
}

/** The website's policy pages, opened in the browser rather than copied into the app. */
const POLICIES = [
  { label: "Privacy policy", path: "/privacy", Icon: ShieldCheck },
  { label: "Terms of use", path: "/terms", Icon: ShieldCheck },
  { label: "Cancellations & returns", path: "/cancellation-returns", Icon: Truck },
] as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    padding: space.s4,
    gap: space.s4,
  },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  walletRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  header: { gap: space.s1 },
  section: { gap: space.s2 },
  chefCard: {
    borderColor: colors.goldBorder,
    borderWidth: 1.5,
    backgroundColor: colors.surface2,
  },
  chefHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chefBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
  },
});
