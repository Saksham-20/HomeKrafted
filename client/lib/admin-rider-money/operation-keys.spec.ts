import {
  createOperationKeys,
  depositVerifyOperation,
  payoutGenerateOperation,
  payoutPayOperation,
} from "./operation-keys";

function counter() {
  let n = 0;
  return () => `key-${++n}`;
}

describe("an operation's idempotency key", () => {
  it("is the same across a retry of the same operation", () => {
    // The request timed out; the operator presses the button again. If this
    // minted a new key the server could not recognise the retry and would
    // apply the deposit twice.
    const keys = createOperationKeys(counter());
    const op = depositVerifyOperation("dep-1");
    const first = keys.keyFor(op);
    expect(keys.keyFor(op)).toBe(first);
    expect(keys.keyFor(op)).toBe(first);
  });

  it("is a new key for the next operation after the last one finished", () => {
    const keys = createOperationKeys(counter());
    const op = payoutGenerateOperation("2026-09-14", "2026-09-20");
    const first = keys.keyFor(op);
    keys.release(op);
    const second = keys.keyFor(op);
    expect(second).not.toBe(first);
    expect(second).toBe("key-2");
  });

  it("is a different key for a different target", () => {
    const keys = createOperationKeys(counter());
    expect(keys.keyFor(depositVerifyOperation("dep-1"))).not.toBe(keys.keyFor(depositVerifyOperation("dep-2")));
  });

  it("does not let releasing one operation disturb another in flight", () => {
    const keys = createOperationKeys(counter());
    const a = keys.keyFor(payoutPayOperation("p-1"));
    const b = keys.keyFor(payoutPayOperation("p-2"));
    keys.release(payoutPayOperation("p-1"));
    expect(keys.keyFor(payoutPayOperation("p-2"))).toBe(b);
    expect(keys.keyFor(payoutPayOperation("p-1"))).not.toBe(a);
  });

  it("mints nothing until a key is asked for", () => {
    const mint = jest.fn(counter());
    const keys = createOperationKeys(mint);
    expect(mint).not.toHaveBeenCalled();
    keys.keyFor("x");
    keys.keyFor("x");
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it("releasing an operation that never had a key is harmless", () => {
    const keys = createOperationKeys(counter());
    expect(() => keys.release("never-used")).not.toThrow();
  });
});

describe("operation names", () => {
  it("keep verify, pay and generate apart even for the same id", () => {
    const names = new Set([
      depositVerifyOperation("x"),
      payoutPayOperation("x"),
      payoutGenerateOperation("x", "x"),
    ]);
    expect(names.size).toBe(3);
  });

  it("make the period part of a generate run's identity", () => {
    expect(payoutGenerateOperation("2026-09-14", "2026-09-20")).not.toBe(
      payoutGenerateOperation("2026-09-14", "2026-09-21"),
    );
  });
});
