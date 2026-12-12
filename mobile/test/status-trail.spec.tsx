/**
 * The order timeline, and the vocabulary it stopped speaking.
 *
 * It was `● Order received` / `○ Being made now` as characters inside a
 * `Text` — a filled disc above four hollow ones, which is a radio
 * group's exact shape on a screen where nothing is choosable. The
 * replacement is a drawn rail, so what is asserted here is that the
 * three states stay three (reached, current, still to come) and that the
 * connector fills exactly as far as the order has got.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { View } from "react-native";

import { getOrderStatusSteps } from "@shared/api/history";

import { StatusTrail, type TrailStep } from "@/components/StatusTrail";
import { colors } from "@/theme";

/** Rendered inside `act`, like every other screen spec here — without it
 *  the tree's effects run after jest has torn the environment down. */
function render(steps: TrailStep[]): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<StatusTrail steps={steps} />);
  });
  return tree;
}

function flatten(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  return (style ?? {}) as Record<string, unknown>;
}

/** Every lit segment of the rail, in order. */
function litSegments(tree: ReactTestRenderer): number {
  return tree.root
    .findAllByType(View)
    .map((node) => flatten(node.props.style))
    .filter((s) => s.backgroundColor === colors.pine && s.position === "absolute").length;
}

const steps: TrailStep[] = [
  { label: "Order received", done: true },
  { label: "Being made now", done: true, current: true },
  { label: "Packed with care", done: false },
  { label: "On its way", done: false },
];

test("the rail is lit exactly as far as the order has got", () => {
  const tree = render(steps);
  // Two reached steps join over one gap, and each side of that gap is
  // drawn by its own row — so two lit halves, and nothing past the
  // current dot.
  expect(litSegments(tree)).toBe(2);
});

test("a fresh order lights nothing past its first stage", () => {
  const fresh = getOrderStatusSteps("placed").map((step) => ({ ...step }));
  const tree = render(fresh);
  // One reached step joins nothing, so no segment is lit at all. A line
  // running off a single dot would draw the track into a stage the
  // kitchen has not recorded.
  expect(litSegments(tree)).toBe(0);
});

test("the whole trail announces one position, not five labels", () => {
  const tree = render(steps);
  const list = tree.root
    .findAllByType(View)
    .filter((node) => node.props.accessibilityRole === "list");
  expect(list).toHaveLength(1);
  expect(list[0].props.accessibilityLabel).toBe("Order progress: Being made now");
});

test("current, reached and still-to-come are three states, not two", () => {
  const tree = render(steps);
  const fills = tree.root
    .findAllByType(View)
    .map((node) => flatten(node.props.style))
    .filter((s) => s.borderRadius === 999);
  // The halo behind the current step is what makes "you are here"
  // findable without a second colour or the word "current".
  expect(fills.some((s) => s.backgroundColor === colors.pineTint)).toBe(true);
  // A stage still to come is hollow, not a faded fill — a fill at any
  // opacity reads as partly done.
  expect(fills.some((s) => s.backgroundColor === colors.bg && s.borderWidth === 2)).toBe(true);
});
