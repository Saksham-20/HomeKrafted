/**
 * A minimal screen-render harness on `react-test-renderer` (already a
 * devDependency — no testing-library added for R4). It wraps a screen in
 * the two providers every screen reads (React Query, i18n) and offers the
 * handful of queries the R4 specs need: find a control by its visible
 * label, read text, press.
 *
 * `press` refuses a disabled control, because calling `props.onPress`
 * directly would otherwise "tap" a button a real thumb cannot — which
 * would let a spec pass on behaviour the app does not have.
 */
import React, { act } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { I18nProvider } from "@/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

export interface Rendered {
  tree: ReactTestRenderer;
  client: QueryClient;
}

// Every screen rendered by a spec is unmounted and its query cache cleared
// afterwards. Left mounted, React Query's listeners and gc bookkeeping keep
// the jest worker alive after the run ("did not exit one second after the
// test run") — which reads as a hung suite in CI.
const mounted: Rendered[] = [];

afterEach(async () => {
  for (const { tree, client } of mounted.splice(0)) {
    await act(async () => {
      tree.unmount();
    });
    client.clear();
  }
});

export async function renderScreen(element: React.ReactElement): Promise<Rendered> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <QueryClientProvider client={client}>
        <I18nProvider>{element}</I18nProvider>
      </QueryClientProvider>,
    );
  });
  await flush();
  const rendered = { tree, client };
  mounted.push(rendered);
  return rendered;
}

/** Every string under a node, in order, joined by a space. */
export function textContent(node: ReactTestInstance | string): string {
  if (typeof node === "string") return node;
  return node.children.map((child) => (typeof child === "string" ? child : textContent(child))).join(" ").replace(/\s+/g, " ").trim();
}

export function allText(tree: ReactTestRenderer): string {
  return textContent(tree.root);
}

function isControl(node: ReactTestInstance): boolean {
  return typeof node.props?.onPress === "function" && Boolean(node.props.accessibilityRole);
}

/** The outermost pressable whose visible text or accessibility label equals `label` exactly. */
export function findControl(tree: ReactTestRenderer, label: string | RegExp): ReactTestInstance | undefined {
  const matches = (candidate: string) => (typeof label === "string" ? candidate === label : label.test(candidate));
  return tree.root.findAll(
    (node) => isControl(node) && (matches(textContent(node)) || matches(String(node.props.accessibilityLabel ?? ""))),
  )[0];
}

export function requireControl(tree: ReactTestRenderer, label: string | RegExp): ReactTestInstance {
  const control = findControl(tree, label);
  if (!control) throw new Error(`No control labelled ${String(label)}. Screen text: ${allText(tree)}`);
  return control;
}

export function isDisabled(control: ReactTestInstance): boolean {
  return Boolean(control.props.disabled) || Boolean(control.props.accessibilityState?.disabled);
}

export async function press(tree: ReactTestRenderer, label: string | RegExp): Promise<void> {
  const control = requireControl(tree, label);
  if (isDisabled(control)) throw new Error(`Control ${String(label)} is disabled — a real tap would do nothing.`);
  await act(async () => {
    control.props.onPress();
  });
  await flush();
}

export function findCheckboxes(tree: ReactTestRenderer): ReactTestInstance[] {
  return tree.root.findAll((node) => node.props?.accessibilityRole === "checkbox" && typeof node.props.onPress === "function");
}

export async function typeInto(tree: ReactTestRenderer, label: string, value: string): Promise<void> {
  const input = tree.root.findAll((node) => node.props?.accessibilityLabel === label && typeof node.props.onChangeText === "function")[0];
  if (!input) throw new Error(`No text field labelled ${label}`);
  await act(async () => {
    input.props.onChangeText(value);
  });
}
