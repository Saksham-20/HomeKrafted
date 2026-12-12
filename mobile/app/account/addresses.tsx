/**
 * The address book.
 *
 * **Every list operation re-reads rather than guessing.** The server owns
 * two things a client cannot derive: the id it assigns, and which row is
 * the default after a write. Deleting the default promotes another, and
 * the web guesses *its own first row* — which is the client's ordering,
 * not the server's. That guess decides where every unassigned cart line
 * ships, so it is worth a round trip.
 *
 * **A refusal is shown where the change would have gone.** The server
 * refuses a malformed phone or pincode; without the message the row
 * simply never changed and nothing said why.
 *
 * **Deleting is a two-step in our own type, never an OS alert.** The
 * portal rule is that a decision needing confirmation is inline, with the
 * sentence saying what the button does *before* it — and on a phone an
 * `Alert.alert` is worse than the web's `window.confirm`, because it also
 * blocks the JS thread.
 *
 * **A failed read is a Notice with Try again, never the empty state.** An
 * empty address book and an address book we could not load look identical
 * otherwise, and one of them is somebody's saved addresses.
 */
import { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import {
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
} from "@shared/api/addresses";
import { apiErrorMessage } from "@shared/api/errors";
import type { Address } from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import {
  AddressForm,
  EMPTY_ADDRESS_FORM,
  isCompleteAddress,
  type AddressFormValues,
} from "@/checkout/AddressForm";
import { Button } from "@/components/Button";
import { Badge } from "@/components/Chip";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useAddresses } from "@/query/account";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

function toForm(address: Address): AddressFormValues {
  return {
    label: address.label,
    recipientName: address.recipientName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? "",
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    instructions: address.instructions ?? "",
  };
}

function toInput(values: AddressFormValues) {
  return {
    label: values.label,
    recipientName: values.recipientName,
    phone: values.phone,
    line1: values.line1,
    line2: values.line2 || undefined,
    city: values.city,
    state: values.state,
    pincode: values.pincode,
    instructions: values.instructions || undefined,
  };
}

export default function AddressBookScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const addresses = useAddresses(Boolean(user));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<AddressFormValues>(EMPTY_ADDRESS_FORM);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which row is mid-delete. The confirmation is inline, not an alert. */
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  function closeForm() {
    setAdding(false);
    setEditingId(null);
    setForm(EMPTY_ADDRESS_FORM);
    setShowErrors(false);
  }

  async function save() {
    if (!isCompleteAddress(form, true)) {
      setShowErrors(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingId) await updateAddress(editingId, toInput(form));
      else await createAddress(toInput(form));
      await addresses.refetch();
      closeForm();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not save this address. Check the details."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteAddress(id);
      // Re-read rather than filtering locally: deleting the default makes
      // the server promote another, and which one is its answer.
      await addresses.refetch();
      setConfirmingDelete(null);
      if (editingId === id) closeForm();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not delete this address. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault(id: string) {
    setBusy(true);
    setError(null);
    try {
      await setDefaultAddress(id);
      await addresses.refetch();
    } catch (cause) {
      setError(apiErrorMessage(cause, "We could not change your default address. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Sign in to see your addresses"
          body="Your address book lives with your account, so it is there on every device you sign in on."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (addresses.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="addresses" own="your address book">
          <SkeletonBlock height={96} />
          <SkeletonBlock height={96} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (addresses.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void addresses.refetch()}>
          {"We could not load your address book. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  const rows = addresses.data ?? [];
  const formOpen = adding || editingId !== null;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      data={rows}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="h1">Address book</Text>
          <Text variant="body" color="muted">
            {"Where your orders go. The one marked default is what new orders use."}
          </Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {formOpen ? (
            <Card style={styles.section}>
              <Text variant="cardTitle">{editingId ? "Edit address" : "New address"}</Text>
              <AddressForm values={form} onChange={setForm} full showErrors={showErrors} />
              <View style={styles.row}>
                <Button variant="primary" onPress={() => void save()} busy={busy}>
                  Save
                </Button>
                <Button variant="secondary" onPress={closeForm}>
                  Cancel
                </Button>
              </View>
            </Card>
          ) : (
            <Button variant="secondary" onPress={() => setAdding(true)}>
              Add an address
            </Button>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <Card style={styles.section}>
          <View style={styles.titleRow}>
            <Text variant="cardTitle">{item.label}</Text>
            {item.isDefault ? <Badge tone="pine">Default</Badge> : null}
          </View>
          <Text variant="small" color="muted">
            {[item.recipientName, item.phone].filter(Boolean).join(" · ")}
          </Text>
          <Text variant="small" color="muted">
            {[item.line1, item.line2, item.city, item.state, item.pincode]
              .filter(Boolean)
              .join(", ")}
          </Text>
          {item.instructions ? (
            <Text variant="small" color="muted">
              {item.instructions}
            </Text>
          ) : null}

          {confirmingDelete === item.id ? (
            <View style={styles.confirm}>
              {/* The sentence before the button, not inside it. */}
              <Text variant="small">
                {`Delete "${item.label}"? Orders already placed to it are not affected.`}
              </Text>
              <View style={styles.row}>
                <Button variant="primary" onPress={() => void remove(item.id)} busy={busy}>
                  Delete
                </Button>
                <Button variant="secondary" onPress={() => setConfirmingDelete(null)}>
                  Keep it
                </Button>
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <Button
                variant="secondary"
                onPress={() => {
                  setAdding(false);
                  setEditingId(item.id);
                  setForm(toForm(item));
                  setShowErrors(false);
                }}
              >
                Edit
              </Button>
              {!item.isDefault ? (
                <Button variant="secondary" onPress={() => void makeDefault(item.id)} busy={busy}>
                  Make default
                </Button>
              ) : null}
              <Button variant="secondary" onPress={() => setConfirmingDelete(item.id)}>
                Delete
              </Button>
            </View>
          )}
        </Card>
      )}
      ListEmptyComponent={
        formOpen ? null : (
          <EmptyState
            title="No addresses yet"
            body="Add one here, or at checkout when you place your first order."
            action={{ label: "Add an address", onPress: () => setAdding(true) }}
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s3, paddingBottom: space.s8 },
  header: { gap: space.s3, paddingBottom: space.s2 },
  section: { gap: space.s2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.s2, marginTop: space.s1 },
  confirm: { gap: space.s2, marginTop: space.s1 },
  gap: { marginTop: space.s3 },
});
