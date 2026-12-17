/**
 * HomeKrafter Kitchen Profile & Storefront Customizer.
 *
 * Customize kitchen name, cooking story bio, chef avatar portrait,
 * and hygiene/FSSAI registration credentials.
 */
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { makesFood } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { AvatarPicker } from "@/components/AvatarPicker";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { ShieldCheck } from "@/components/icons";
import { useMySeller, useSellerStorefront, useUpdateSellerStorefront } from "@/query/seller";
import { colors, space } from "@/theme";

export default function SellerProfileScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;

  const vendorQuery = useSellerStorefront(seller?.vendorId);
  const updateMutation = useUpdateSellerStorefront();

  const vendor = vendorQuery.data;

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [avatarSrc, setAvatarSrc] = useState("");
  const [fssaiNumber, setFssaiNumber] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Seeded once per shop, during render: an effect re-ran on every refetch
  // (focus, reconnect) and overwrote whatever was being typed.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  if (vendor && seededFor !== vendor.id) {
    setSeededFor(vendor.id);
    setName(vendor.name || "");
    setBio(vendor.bio || "");
    setLocation(vendor.location || "");
    setAvatarSrc(vendor.avatarSrc || "");
  }

  const handleSave = async () => {
    if (!seller?.vendorId) return;
    setStatusMessage(null);
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage("Shop name cannot be empty.");
      return;
    }

    try {
      await updateMutation.mutateAsync({
        vendorId: seller.vendorId,
        input: {
          name: name.trim(),
          bio: bio.trim(),
          location: location.trim() || "Tricity",
          avatarSrc: avatarSrc || undefined,
        },
      });
      setStatusMessage("Shop profile updated successfully!");
    } catch {
      setErrorMessage("Could not update shop profile. Please try again.");
    }
  };

  if (sellerQuery.isPending || vendorQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="Storefront" title="Shop Profile" lead="Loading settings..." />
        <SkeletonBlock height={120} />
        <SkeletonBlock height={200} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || vendorQuery.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Profile unavailable"
          body="There was an error loading your shop storefront settings."
          action={{ label: "Retry", onPress: () => void vendorQuery.refetch() }}
        />
      </View>
    );
  }

  const sellsFood = makesFood(seller.specialties);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={vendorQuery.isRefetching} onRefresh={() => void vendorQuery.refetch()} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="HomeKrafter Storefront"
        title="Shop Profile &amp; Bio"
        lead="Your maker story and storefront persona as seen by buyers."
      />

      {statusMessage ? <Notice tone="info">{statusMessage}</Notice> : null}
      {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}

      {/* Avatar Picker */}
      <Card style={styles.section}>
        <Eyebrow color="pine">Maker Portrait</Eyebrow>
        <Text variant="small" color="muted">
          Choose a hand-drawn character or upload your own portrait photo.
        </Text>
        <AvatarPicker
          value={avatarSrc}
          onChange={setAvatarSrc}
          fallbackLetter={name ? name[0].toUpperCase() : "H"}
        />
      </Card>

      {/* Shop Identity & Story */}
      <Card style={styles.section}>
        <Eyebrow color="pine">Shop Identity</Eyebrow>
        <Field
          label="Shop / Business Name"
          value={name}
          onChangeText={setName}
          example={sellsFood ? "e.g. Dadi's Rasoi" : "e.g. Wax & Wick Studio"}
          help="The public name of your shop shown on cards and storefronts."
        />

        <Field
          label="Neighborhood / Area"
          value={location}
          onChangeText={setLocation}
          example="e.g. Sector 35, Chandigarh"
          help="Your general neighborhood (buyers see this rounded to 1 km)."
        />

        <Field
          label="Maker Story &amp; Bio"
          value={bio}
          onChangeText={setBio}
          example={
            sellsFood
              ? "e.g. Cooking authentic small-batch Punjabi food using family heritage recipes..."
              : "e.g. Hand-poured soy candles and small-batch ceramic gifts made at home..."
          }
          multiline
          numberOfLines={4}
          help="Share how you make your products, your materials or ingredients, and your care approach."
        />
      </Card>

      {/* Credentials & Hygiene (food makers only) */}
      {sellsFood ? (
        <Card style={styles.section}>
          <View style={styles.fssaiHeader}>
            <ShieldCheck size={18} color={colors.pine} strokeWidth={2} />
            <Eyebrow color="pine">Hygiene &amp; License</Eyebrow>
          </View>
          <Field
            label="FSSAI Registration Number"
            value={fssaiNumber}
            onChangeText={setFssaiNumber}
            example="e.g. 20824003000123"
            help="14-digit FSSAI food registration number. Displays a verified badge on your storefront."
          />
        </Card>
      ) : null}

      {/* Save Button */}
      <Button
        variant="primary"
        onPress={() => void handleSave()}
        disabled={updateMutation.isPending}
      >
        {updateMutation.isPending ? "Saving changes..." : "Save Shop Profile"}
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  section: {
    gap: space.s3,
    padding: space.s4,
  },
  fssaiHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
  },
});

