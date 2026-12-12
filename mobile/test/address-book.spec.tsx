/**
 * The address book, and the guess the web makes that this does not.
 *
 * Deleting the default address makes the **server** promote another one,
 * and the web promotes *its own first row* — the client's ordering, not
 * the server's. Which row ends up default decides where every unassigned
 * cart line ships, so it is worth a round trip rather than a guess.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Address } from "@shared/types";

import { ApiError } from "@/platform/http";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import AddressBookScreen from "../app/account/addresses";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const mockApi = {
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  setDefault: jest.fn(),
};
jest.mock("@shared/api/addresses", () => ({
  createAddress: (input: unknown) => mockApi.create(input),
  updateAddress: (id: string, input: unknown) => mockApi.update(id, input),
  deleteAddress: (id: string) => mockApi.remove(id),
  setDefaultAddress: (id: string) => mockApi.setDefault(id),
}));

const mockState = { rows: [] as Address[], error: false };
const mockRefetch = jest.fn();
jest.mock("@/query/account", () => ({
  useAddresses: () => ({
    data: mockState.rows,
    isPending: false,
    isError: mockState.error,
    refetch: mockRefetch,
  }),
}));

jest.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const HOME: Address = {
  id: "a1",
  userId: "u1",
  label: "Home",
  recipientName: "Ananya",
  phone: "+919876543210",
  line1: "42 Sector 15",
  city: "Chandigarh",
  state: "Chandigarh",
  pincode: "160015",
  country: "India",
  isDefault: true,
} as Address;

const WORK: Address = { ...HOME, id: "a2", label: "Work", isDefault: false };

/** `VirtualizedList`'s `updateCellsBatchingPeriod` default. */
const LIST_BATCHING_PERIOD_MS = 60;

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

function pressablesLabelled(tree: ReactTestRenderer, label: string) {
  return tree.root.findAll(
    (node) =>
      typeof node.type !== "string" &&
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel === label || node.props.children === label),
  );
}

async function mount(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AddressBookScreen />);
  });
  // See `wallet-screen.spec.tsx` — a green suite that prints act()
  // warnings is how everybody learns to ignore warnings.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, LIST_BATCHING_PERIOD_MS));
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockState.rows = [HOME, WORK];
  mockState.error = false;
});

test("deleting re-reads instead of guessing which row became default", async () => {
  mockApi.remove.mockResolvedValue(undefined);
  const tree = await mount();

  // Two steps in our own type, never an OS alert — which on a phone also
  // blocks the JS thread.
  const [firstDelete] = pressablesLabelled(tree, "Delete");
  await act(async () => firstDelete.props.onPress());
  expect(textOf(tree)).toContain('Delete "Home"?');
  expect(mockApi.remove).not.toHaveBeenCalled();

  const [confirm] = pressablesLabelled(tree, "Delete");
  await act(async () => confirm.props.onPress());

  expect(mockApi.remove).toHaveBeenCalledWith("a1");
  expect(mockRefetch).toHaveBeenCalled();
});

test("a refusal is shown where the change would have gone", async () => {
  // The server refuses a malformed phone or pincode. Without the message
  // the row simply never changed and nothing said why.
  // A real `ApiError`, because that is what `apiErrorMessage` reads: a
  // plain Error falls back to the generic copy, and the whole point is
  // that the server's own sentence survives.
  mockApi.remove.mockRejectedValue(
    new ApiError(409, "CONFLICT", "This address is on an open order."),
  );
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Delete")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Delete")[0].props.onPress());

  expect(textOf(tree)).toContain("This address is on an open order.");
});

test("the default row offers no 'make default', and every other one does", async () => {
  const tree = await mount();
  // One Work row, no Home row: a control that does nothing is the defect
  // this codebase keeps finding.
  expect(pressablesLabelled(tree, "Make default")).toHaveLength(1);
});

test("saving refuses an address with no name, before any request", async () => {
  // `label` is required here and not at checkout — a list of rows with no
  // names is a list nobody can choose from.
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Add an address")[0].props.onPress());
  await act(async () => pressablesLabelled(tree, "Save")[0].props.onPress());

  expect(mockApi.create).not.toHaveBeenCalled();
  expect(textOf(tree)).toContain("This one is needed.");
});

test("editing loads the row, including the notes the rider reads", async () => {
  mockState.rows = [{ ...HOME, instructions: "Ring the top bell." }];
  const tree = await mount();
  await act(async () => pressablesLabelled(tree, "Edit")[0].props.onPress());

  const [notes] = tree.root.findAllByProps({ label: "Delivery notes" });
  expect(notes.props.value).toBe("Ring the top bell.");
});

test("a failed read is a Notice with Try again, never the empty state", async () => {
  // An empty address book and one we could not load look identical
  // otherwise, and one of them is somebody's saved addresses.
  mockState.error = true;
  mockState.rows = [];
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("We could not load your address book");
  expect(text).not.toContain("No addresses yet");
  expect(pressablesLabelled(tree, "Try again")).toHaveLength(1);
});

test("an empty book names the next action", async () => {
  mockState.rows = [];
  const tree = await mount();
  const text = textOf(tree);
  expect(text).toContain("No addresses yet");
  expect(text).toContain("or at checkout");
});
