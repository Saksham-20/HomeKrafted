/**
 * The first-week checklist on a HomeKrafter's dashboard (2026-12-13).
 *
 * Marketplaces that onboard home makers well walk them through opening a
 * shop as a short list of steps: Etsy's "open your shop" flow, Amazon
 * Karigar's first-30-days hand-holding. This is that list, built only from
 * numbers the portal already reads, so it never claims a step is undone
 * because a read failed: a step whose input is unknown is left out.
 *
 * Pure and DOM-free: `client/lib` is compiled by the native app too.
 */
export interface GettingStartedInput {
  /** `OwnVendorProfile.completion.percent`; undefined when it could not be read. */
  profilePercent?: number;
  listingsCount?: number;
  activeListingsCount?: number;
  pendingListingsCount?: number;
}

export interface GettingStartedStep {
  id: "about" | "first-product" | "three-on-sale";
  label: string;
  done: boolean;
  href: string;
  /** Where they are on it, when there is something to say. */
  detail?: string;
}

/** How many products on sale counts as an open shop. */
export const PRODUCTS_FOR_OPEN_SHOP = 3;

export function gettingStartedSteps(input: GettingStartedInput): GettingStartedStep[] {
  const steps: GettingStartedStep[] = [];

  if (input.profilePercent !== undefined) {
    const done = input.profilePercent >= 100;
    steps.push({
      id: "about",
      label: "Tell buyers about you",
      done,
      href: "/seller/profile",
      detail: done ? undefined : `${input.profilePercent}% done`,
    });
  }

  if (input.listingsCount !== undefined) {
    steps.push({
      id: "first-product",
      label: "Add your first product",
      done: input.listingsCount > 0,
      href: "/seller/listings/new",
    });
  }

  if (input.activeListingsCount !== undefined) {
    const live = input.activeListingsCount;
    const pending = input.pendingListingsCount ?? 0;
    const done = live >= PRODUCTS_FOR_OPEN_SHOP;
    const parts = [`${live} on sale`];
    if (pending > 0) parts.push(`${pending} waiting for approval`);
    steps.push({
      id: "three-on-sale",
      label: `Have ${PRODUCTS_FOR_OPEN_SHOP} products on sale`,
      done,
      href: "/seller/listings",
      detail: done ? undefined : parts.join(" · "),
    });
  }

  return steps;
}

/** Whether the card has anything left to ask. Nothing known means nothing to show. */
export function hasStepsLeft(steps: readonly GettingStartedStep[]): boolean {
  return steps.some((step) => !step.done);
}
