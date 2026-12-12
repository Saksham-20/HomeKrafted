import {
  currentPath,
  pendingRedirect,
  redirect,
  registerNavigator,
  resetNavigator,
} from "@/platform/navigation";

beforeEach(resetNavigator);

test("a redirect before the router mounts is held, not dropped", () => {
  redirect("/set-password");
  expect(pendingRedirect()).toBe("/set-password");

  const seen: string[] = [];
  registerNavigator((p) => seen.push(p));
  // A revoked refresh token on a cold start fires before the first
  // screen exists. Dropping it is how M39's closed loop happened.
  expect(seen).toEqual(["/set-password"]);
  expect(pendingRedirect()).toBeNull();
});

test("once registered, redirects go straight through", () => {
  const seen: string[] = [];
  registerNavigator((p) => seen.push(p), () => "/checkout");
  redirect("/login");
  expect(seen).toEqual(["/login"]);
  expect(currentPath()).toBe("/checkout");
});

test("a throwing path reader is not allowed to break the error path", () => {
  registerNavigator(() => {}, () => {
    throw new Error("no router yet");
  });
  expect(currentPath()).toBeNull();
});
