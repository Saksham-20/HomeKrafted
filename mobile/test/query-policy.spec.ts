/**
 * The three ways TanStack Query's defaults are wrong for this API.
 *
 * All three are cheap to get wrong and expensive to notice: a retried
 * refusal looks like a slow screen, a retried 429 looks like a throttle
 * working correctly, and a persisted order list looks like nothing at all
 * until somebody reads the file.
 */

import { ApiError } from "@/platform/http";
import { PERSISTED_ROOTS, POLL_FLOOR_MS, createQueryClient, isRetryable, shouldPersist } from "@/query/client";

describe("a refusal is an answer, not a failure", () => {
  test.each([400, 401, 403, 404, 409, 422])("%i is never retried", (status) => {
    // Each of these carries the sentence saying what to do next. Retrying
    // turns one clear message into a four-second wait and the same message.
    expect(isRetryable(new ApiError(status, "X", "no"))).toBe(false);
  });

  test("a 429 is never retried at any level", () => {
    // The throttler returns the WHOLE remaining window — 60s here — so a
    // retry inside it cannot succeed. And both limits key on client IP,
    // so on carrier-grade NAT an app that retries can 429 a whole
    // carrier rather than one user.
    expect(isRetryable(new ApiError(429, "RATE_LIMITED", "slow down"))).toBe(false);
  });

  test("a 5xx and an unreachable server are retried", () => {
    expect(isRetryable(new ApiError(500, "X", "boom"))).toBe(true);
    // Status 0 is our own code for "no response at all", chosen so it
    // cannot collide with a real HTTP status.
    expect(isRetryable(new ApiError(0, "NETWORK_ERROR", "offline"))).toBe(true);
    expect(isRetryable(new ApiError(0, "SERVER_UNREACHABLE", "us"))).toBe(true);
  });

  test("a non-ApiError is not retried", () => {
    // A TypeError from our own code is a bug; running it three times
    // makes it three bugs.
    expect(isRetryable(new Error("undefined is not a function"))).toBe(false);
  });
});

describe("only public catalogue data reaches the disk", () => {
  const persisted = (key: unknown[]) => shouldPersist({ queryKey: key } as never);

  test("catalogue roots are cached offline", () => {
    expect(persisted(["products", { page: 1 }])).toBe(true);
    expect(persisted(["vendors", "dadis-kitchen"])).toBe(true);
  });

  test("anything owner-scoped is memory-only", () => {
    // AsyncStorage on Android is a plaintext file. A cached product list
    // is a catalogue anybody could browse; a cached order list is
    // somebody's address, their name and what they eat.
    for (const root of ["orders", "wallet", "addresses", "seller", "notifications", "me"]) {
      expect(persisted([root])).toBe(false);
    }
  });

  test("an unknown root is NOT persisted", () => {
    // The allowlist direction is the whole point: "cache everything and
    // exclude the sensitive bits" fails open the first time somebody adds
    // a key nobody thought about.
    expect(persisted(["something-nobody-considered"])).toBe(false);
    expect(persisted([])).toBe(false);
  });

  test("the allowlist holds no owner-scoped root today", () => {
    for (const root of PERSISTED_ROOTS) {
      expect(["orders", "wallet", "addresses", "seller", "me", "cart"]).not.toContain(root);
    }
  });
});

test("a foreground poll may not run faster than the carrier NAT allows", () => {
  expect(POLL_FLOOR_MS).toBeGreaterThanOrEqual(30_000);
});

describe("a mutation is a deliberate act", () => {
  const defaults = createQueryClient().getDefaultOptions().mutations;

  test("is never retried automatically", () => {
    expect(defaults?.retry).toBe(false);
  });

  test("is never held back for a connection and then fired unattended", () => {
    // `online` (the default) pauses a mutation while offline and sends it when
    // the connection returns — a deferred automatic retry of something the
    // buyer pressed a minute ago and has since walked away from.
    expect(defaults?.networkMode).toBe("always");
  });
});
