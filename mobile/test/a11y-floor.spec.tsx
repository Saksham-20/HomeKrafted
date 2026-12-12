/**
 * The accessibility floor, in the two forms it can be checked.
 *
 * This is the app's analogue of `client/lib/keyboard-activation.spec.ts`,
 * and the failure it guards against is the same one wearing different
 * clothes. On the web every product card was a `role="button"` div whose
 * `onClick` does not fire for Enter or Space — focusable, un-openable, on
 * every grid, for months. It survived review because the markup reads
 * fine and a mouse never notices; only pressing Tab finds it.
 *
 * React Native cannot reproduce *that* bug (there is no keyboard
 * activation to miss), but it reproduces the shape: a `Pressable` with no
 * `accessibilityRole` is announced as nothing, and an icon-only control
 * with no label is announced as "button" and nothing else. Neither is
 * visible from looking at the screen.
 *
 * Two halves, because neither alone is enough:
 *
 * 1. A **source scan** over every `Pressable` in the tree — a rendering
 *    test only covers the props a test happens to pass.
 * 2. **Render tests** over the primitives, because a prop being present
 *    in source says nothing about what actually reaches the tree.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import renderer, { type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import { Button, IconButton, MIN_TAP } from "@/components/Button";
import { Badge, Chip, ChipGroup } from "@/components/Chip";
import { EmptyState } from "@/components/EmptyState";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";

// ---------------------------------------------------------------- source

const ROOTS = [path.resolve(__dirname, "../src"), path.resolve(__dirname, "../app")];

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * A `<Pressable>` whose props may legitimately carry no role, with the
 * reason. A registry, not a list — a rename fails the build rather than
 * silently widening it.
 */
const ROLELESS_ALLOWED: Record<string, string> = {
  "src/components/Sheet.tsx":
    "the scrim is a dismiss surface, not a control — it carries an accessibilityLabel and the sheet's own close button is the announced way out",
};

const files = ROOTS.flatMap(sourceFiles).map((f) => ({
  rel: path.relative(path.resolve(__dirname, ".."), f),
  code: stripComments(readFileSync(f, "utf8")),
}));

test("the scan has something to scan", () => {
  expect(files.filter((f) => f.code.includes("<Pressable")).length).toBeGreaterThan(3);
});

/**
 * A JSX opening tag's props, brace-aware.
 *
 * `/<Pressable[\s\S]*?>/` looks right and is wrong: a `style={({ pressed })
 * => [...]}` prop contains `=>`, and the non-greedy match ends at that
 * `>` — so the scan sees a third of the props and reports three false
 * offenders. Tracking brace depth and taking the first `>` at depth zero
 * is what actually finds the end of the tag. (Same lesson as the
 * comment-stripping rule these structural specs already follow: a scan
 * that is approximately right fails in whichever direction is quiet.)
 */
function openingTags(code: string, tag: string): string[] {
  const out: string[] = [];
  const marker = `<${tag}`;
  for (let i = code.indexOf(marker); i !== -1; i = code.indexOf(marker, i + 1)) {
    // Guard against matching `<PressableFoo`.
    if (/[A-Za-z0-9_]/.test(code[i + marker.length] ?? "")) continue;
    let depth = 0;
    for (let j = i + marker.length; j < code.length; j += 1) {
      const c = code[j];
      if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) {
        out.push(code.slice(i, j + 1));
        break;
      }
    }
  }
  return out;
}

test("every Pressable declares what it is", () => {
  const offenders: string[] = [];
  for (const { rel, code } of files) {
    if (ROLELESS_ALLOWED[rel]) continue;
    for (const tag of openingTags(code, "Pressable")) {
      if (!/accessibilityRole=/.test(tag)) {
        offenders.push(`${rel}: <Pressable> with no accessibilityRole`);
      }
    }
  }
  expect(offenders).toEqual([]);
});

test("the tag scanner is brace-aware, or it reports fiction", () => {
  // Pinned because the naive regex passed review and produced three false
  // offenders on real files.
  const sample = `<Pressable onPress={x} style={({ pressed }) => [a, b]} accessibilityRole="button">`;
  expect(openingTags(sample, "Pressable")).toHaveLength(1);
  expect(openingTags(sample, "Pressable")[0]).toContain("accessibilityRole");
});

test("the allowlist names real files", () => {
  const rels = files.map((f) => f.rel);
  for (const rel of Object.keys(ROLELESS_ALLOWED)) expect(rels).toContain(rel);
});

test("44 is the tap-target floor and nothing sets a smaller height", () => {
  expect(MIN_TAP).toBe(44);
  // A literal minHeight under 44 on a control is the way this floor gets
  // undercut — the web equivalent is a module re-shrinking an input on
  // mobile after the global rule raised it.
  const offenders: string[] = [];
  for (const { rel, code } of files) {
    for (const m of code.matchAll(/min(?:Height|Width):\s*(\d+)/g)) {
      if (Number(m[1]) > 0 && Number(m[1]) < 44) offenders.push(`${rel}: ${m[0]}`);
    }
  }
  expect(offenders).toEqual([]);
});

// ---------------------------------------------------------------- render

function render(node: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(node);
  });
  return tree;
}

/**
 * Host nodes only.
 *
 * `findAll` walks composites too, so a wrapper that forwards
 * `accessibilityRole` to its child is counted twice or three times. The
 * question here is what the platform's accessibility tree sees, and that
 * is the host elements.
 */
const withRole = (tree: ReactTestRenderer, role: string) =>
  tree.root.findAll((n) => typeof n.type === "string" && n.props.accessibilityRole === role);

describe("what actually reaches the tree", () => {
  test("a button announces its name, its role and whether it is working", () => {
    const tree = render(
      <Button onPress={() => {}} busy>
        Place order
      </Button>,
    );
    const [button] = withRole(tree, "button");
    expect(button).toBeDefined();
    expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  });

  test("an icon-only button cannot exist without a name", () => {
    // The type makes `label` required; this proves it reaches the tree
    // rather than being decoration on the prop table.
    const tree = render(
      <IconButton label="Remove from wishlist" onPress={() => {}} icon={<RNText>x</RNText>} />,
    );
    const [button] = withRole(tree, "button");
    expect(button.props.accessibilityLabel).toBe("Remove from wishlist");
  });

  test("a chip reports its selection, and a chip row is not a tablist", () => {
    // A tablist may only contain tabs — axe calls the web version of this
    // critical, and it shipped on every filter row.
    const tree = render(
      <ChipGroup label="Filters">
        <Chip selected onPress={() => {}}>
          Pickles
        </Chip>
      </ChipGroup>,
    );
    expect(withRole(tree, "button")[0].props.accessibilityState).toMatchObject({ selected: true });
    expect(withRole(tree, "tablist")).toHaveLength(0);
  });

  test("a badge is not a control", () => {
    // It states a fact. Merging it with Chip is how a status label
    // becomes a focusable thing that does nothing when pressed.
    const tree = render(<Badge tone="terracotta">Sold out</Badge>);
    expect(withRole(tree, "button")).toHaveLength(0);
  });

  test("a danger notice interrupts; a success notice does not", () => {
    expect(withRole(render(<Notice tone="danger">No</Notice>), "alert")).toHaveLength(1);
    expect(withRole(render(<Notice tone="success">Yes</Notice>), "alert")).toHaveLength(0);
  });

  test("a failed read offers a retry, and it is a real button", () => {
    // Four consumer error strings on the web say "reload the page", which
    // an app does not have — underneath that copy the gap was that there
    // was no retry affordance at all.
    const tree = render(
      <Notice tone="danger" onRetry={() => {}}>
        We could not load that.
      </Notice>,
    );
    expect(withRole(tree, "button").length).toBeGreaterThan(0);
  });

  test("a field is named and its error is announced, not only coloured", () => {
    const tree = render(
      <Field label="Email or phone" value="" onChangeText={() => {}} error="We don't recognise that." />,
    );
    const input = tree.root.find((n) => n.props.accessibilityLabel === "Email or phone");
    expect(input).toBeDefined();
    // `aria-describedby` has no RN analogue, so the error folds into the
    // hint — the association is what mattered, not the attribute.
    expect(input.props.accessibilityHint).toContain("We don't recognise that.");
    expect(withRole(tree, "alert")).toHaveLength(1);
  });

  test("an empty state names the next action", () => {
    // "Nothing here yet" alone is a dead end.
    const tree = render(
      <EmptyState
        title="No kitchens deliver here yet"
        body="Try another area, or browse everything."
        action={{ label: "Change area", onPress: () => {} }}
      />,
    );
    expect(withRole(tree, "button").length).toBeGreaterThan(0);
  });
});
