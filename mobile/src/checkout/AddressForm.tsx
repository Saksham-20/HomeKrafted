/**
 * The address field set — checkout's "add an address" and the gift
 * recipient, the same two callers the web's has.
 *
 * **It composes `Field`; it does not write a `TextInput`.** That is the
 * portal-kit rule, and it is what carries the label, the announced error
 * and the folded hint to every one of these.
 *
 * **Keyboards and autofill are the port's real work.** On the web these
 * are seven `<input>`s and the browser does the rest. On a phone a
 * `phone-pad` for the phone and a `number-pad` for the pincode is the
 * difference between six taps and a full keyboard, `autoComplete` is what
 * lets the OS fill an address it already knows, and `autoCapitalize` on a
 * name field is the reason "ananya" is not what a maker reads off the
 * label.
 *
 * **Shape is checked, never taste.** `isPincodeShape` is the shared
 * check and is deliberately looser than the server's — the same direction
 * as the two identifier parsers, and for the same reason: a false
 * positive costs one request and a clear 400, a false negative strands
 * somebody at a dead button with a valid address typed in.
 */
import { View, StyleSheet } from "react-native";

import { isPincodeShape } from "@shared/pincode";

import { Field } from "@/components/Field";
import { space } from "@/theme";

export interface AddressFormValues {
  /**
   * "Home", "Mum's". Asked in the address book and **not** at checkout,
   * which labels what it saves "New address" — same as the web. It is a
   * name for a row in a list; asking for one at the moment somebody is
   * paying is a field between them and the button.
   */
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  /** "Ring the top bell." Free text the rider reads; never required. */
  instructions: string;
}

export const EMPTY_ADDRESS_FORM: AddressFormValues = {
  label: "",
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  instructions: "",
};

/**
 * Which fields must be filled before an address can be saved or shipped
 * to. `label` is not among them: checkout does not ask for one, and the
 * address book adds it to its own check.
 */
const REQUIRED: (keyof AddressFormValues)[] = [
  "recipientName",
  "phone",
  "line1",
  "city",
  "state",
  "pincode",
];

/**
 * Whether this is worth sending. `line2` and `instructions` are optional
 * on purpose — a great many Indian addresses are one line, and demanding
 * a second invites a filler word that a rider then has to ignore.
 *
 * `full` adds the name, which the address book requires because a list of
 * rows with no names is a list nobody can choose from.
 */
export function isCompleteAddress(values: AddressFormValues, full = false): boolean {
  const required = full ? [...REQUIRED, "label" as const] : REQUIRED;
  return required.every((key) => values[key].trim().length > 0) && isPincodeShape(values.pincode);
}

export interface AddressFormProps {
  values: AddressFormValues;
  onChange: (values: AddressFormValues) => void;
  /** The address book asks for a name and delivery notes; checkout does not. */
  full?: boolean;
  /**
   * Shown per field, and only once somebody has tried to submit — a form
   * that goes red while it is being typed into is telling somebody off
   * for not having finished.
   */
  showErrors?: boolean;
}

export function AddressForm({
  values,
  onChange,
  full = false,
  showErrors = false,
}: AddressFormProps) {
  function set<K extends keyof AddressFormValues>(key: K, value: AddressFormValues[K]) {
    onChange({ ...values, [key]: value });
  }

  const missing = (key: keyof AddressFormValues) =>
    showErrors && !values[key].trim() ? "This one is needed." : null;

  return (
    <View style={styles.form}>
      {full ? (
        <Field
          label="Name this address"
          value={values.label}
          onChangeText={(text) => set("label", text)}
          autoCapitalize="words"
          example="Home"
          error={missing("label")}
        />
      ) : null}
      <Field
        label="Full name"
        value={values.recipientName}
        onChangeText={(text) => set("recipientName", text)}
        autoComplete="name"
        autoCapitalize="words"
        error={missing("recipientName")}
      />
      <Field
        label="Phone"
        value={values.phone}
        onChangeText={(text) => set("phone", text)}
        keyboardType="phone-pad"
        autoComplete="tel"
        // The rider calls this number, and it is the one field where a
        // typo is not recoverable from the address itself.
        help="The maker or the rider will call this if they cannot find you."
        error={missing("phone")}
      />
      <Field
        label="Address line 1"
        value={values.line1}
        onChangeText={(text) => set("line1", text)}
        autoComplete="address-line1"
        error={missing("line1")}
      />
      <Field
        label="Address line 2"
        value={values.line2}
        onChangeText={(text) => set("line2", text)}
        autoComplete="address-line2"
        help="Optional."
      />
      <Field
        label="City"
        value={values.city}
        onChangeText={(text) => set("city", text)}
        autoComplete="postal-address-locality"
        autoCapitalize="words"
        error={missing("city")}
      />
      <Field
        label="State"
        value={values.state}
        onChangeText={(text) => set("state", text)}
        autoComplete="postal-address-region"
        autoCapitalize="words"
        error={missing("state")}
      />
      <Field
        label="Pincode"
        value={values.pincode}
        onChangeText={(text) => set("pincode", text)}
        keyboardType="number-pad"
        autoComplete="postal-code"
        maxLength={6}
        error={
          showErrors && !isPincodeShape(values.pincode)
            ? "Six digits, and the first one is never 0."
            : null
        }
      />
      {full ? (
        <Field
          label="Delivery notes"
          value={values.instructions}
          onChangeText={(text) => set("instructions", text)}
          multiline
          numberOfLines={2}
          help="Optional. A landmark, a bell to ring, a gate code."
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.s3 },
});
