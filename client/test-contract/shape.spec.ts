/**
 * The shape validator is the instrument the contract run reads its verdict
 * from, so it is tested on its own — with no server — against the exact
 * classes of disagreement it exists to catch. A validator that quietly
 * accepts `null` for `field?: string` would make every other contract check
 * report success for the bug it was written to find.
 */
import { assertNoKeys, expectShape, keysFound, optionalNullable, problemsWith, t } from "./support/shape";

describe("shape validator", () => {
  test("a required field that is missing is reported with its path", () => {
    const problems = problemsWith({ id: "a" }, t.object({ id: t.string, name: t.string }));
    expect(problems).toEqual(["$.name: expected string, got undefined (missing)"]);
  });

  test("optional() accepts a missing key and REJECTS null (null is not 'absent')", () => {
    const check = t.object({ note: t.optional(t.string) });
    expect(problemsWith({}, check)).toEqual([]);
    expect(problemsWith({ note: "x" }, check)).toEqual([]);
    expect(problemsWith({ note: null }, check)).toEqual(["$.note: expected string, got null"]);
  });

  test("nullable() accepts null and REJECTS a missing key (present-but-null is a different claim)", () => {
    const check = t.object({ at: t.nullable(t.string) });
    expect(problemsWith({ at: null }, check)).toEqual([]);
    expect(problemsWith({ at: "x" }, check)).toEqual([]);
    expect(problemsWith({}, check)).toEqual(["$.at: expected string, got undefined (missing)"]);
  });

  test("optionalNullable() is the type `field?: T | null` and accepts all three states", () => {
    const check = t.object({ at: optionalNullable(t.string) });
    expect(problemsWith({}, check)).toEqual([]);
    expect(problemsWith({ at: null }, check)).toEqual([]);
    expect(problemsWith({ at: "x" }, check)).toEqual([]);
    expect(problemsWith({ at: 1 }, check)).toEqual(["$.at: expected string, got number"]);
  });

  test("a wrong primitive is reported, and NaN / Infinity are not numbers", () => {
    const check = t.object({ n: t.number, b: t.boolean, s: t.string });
    expect(problemsWith({ n: "5", b: 1, s: 2 }, check)).toEqual([
      "$.n: expected number, got string",
      "$.b: expected boolean, got number",
      "$.s: expected string, got number",
    ]);
    expect(problemsWith({ n: NaN, b: true, s: "" }, check)).toEqual(["$.n: expected number, got number"]);
    expect(problemsWith({ n: Infinity, b: true, s: "" }, check)).toHaveLength(1);
  });

  test("nested objects and arrays carry the full path", () => {
    const check = t.object({ consents: t.object({ agreementVersion: t.optional(t.string) }), docs: t.arrayOf(t.object({ kind: t.string })) });
    const problems = problemsWith({ consents: { agreementVersion: null }, docs: [{ kind: "a" }, { kind: 3 }] }, check);
    expect(problems).toEqual(["$.consents.agreementVersion: expected string, got null", "$.docs[1].kind: expected string, got number"]);
  });

  test("a flat field where the type says nested (a rider's consents) is a missing key", () => {
    // `AdminRiderDetail.consents` nests `agreementAcceptedAt`; a server that sent it flat would leave the panel's consent rows blank.
    const check = t.object({ consents: t.object({ agreementAcceptedAt: t.optional(t.string) }) });
    expect(problemsWith({ agreementAcceptedAt: "2026-09-25T00:00:00.000Z" }, check)).toEqual([
      "$.consents: expected object, got undefined (missing)",
    ]);
  });

  test("an empty 200 body (undefined) where an object was promised is reported", () => {
    expect(problemsWith(undefined, t.object({ id: t.string }))).toEqual(["$: expected object, got undefined (missing)"]);
    expect(problemsWith(null, t.object({ id: t.string }))).toEqual(["$: expected object, got null"]);
    expect(problemsWith([], t.object({ id: t.string }))).toEqual(["$: expected object, got array"]);
  });

  test("arrayOf rejects a non-array, and accepts an empty array", () => {
    expect(problemsWith({}, t.arrayOf(t.string))).toEqual(["$: expected array, got object"]);
    expect(problemsWith([], t.arrayOf(t.string))).toEqual([]);
  });

  test("oneOf and literal name the value that was sent", () => {
    expect(problemsWith("nope", t.oneOf("a", "b"))).toEqual(['$: expected one of a | b, got "nope"']);
    expect(problemsWith("a", t.oneOf("a", "b"))).toEqual([]);
    expect(problemsWith(false, t.literal(true))).toEqual(["$: expected true, got false"]);
  });

  test("isoDate / isoDateTime accept what Date#toISOString writes and refuse look-alikes", () => {
    expect(problemsWith("2026-09-25", t.isoDate)).toEqual([]);
    expect(problemsWith("2026-09-25T10:20:18.123Z", t.isoDateTime)).toEqual([]);
    expect(problemsWith("2026-09-25T10:20:18Z", t.isoDateTime)).toEqual([]);
    expect(problemsWith("25/09/2026", t.isoDate)).toHaveLength(1);
    expect(problemsWith("2026-09-25", t.isoDateTime)).toHaveLength(1);
    expect(problemsWith("2026-13-40", t.isoDate)).toHaveLength(1);
    expect(problemsWith(1790000000000, t.isoDateTime)).toHaveLength(1);
  });

  test("integer refuses a fraction, a string and NaN (a radius in whole kilometres is not 6.5)", () => {
    expect(problemsWith(6, t.integer)).toEqual([]);
    expect(problemsWith(6.5, t.integer)).toEqual(["$: expected an integer, got number (6.5)"]);
    expect(problemsWith("6", t.integer)).toEqual(["$: expected an integer, got string"]);
    expect(problemsWith(NaN, t.integer)).toHaveLength(1);
  });

  test("matching names what the value should look like and shows what it was", () => {
    const uuid = t.matching(/^c[a-z0-9]{24}$/, "a cuid");
    expect(problemsWith("cabcdefghijklmnopqrstuvwx", uuid)).toEqual([]);
    expect(problemsWith("nope", uuid)).toEqual(['$: expected a cuid, got "nope"']);
    expect(problemsWith(4, uuid)).toEqual(["$: expected a cuid, got 4"]);
  });

  test("nonEmptyString refuses an empty string (an empty url is the same failure as a missing one)", () => {
    expect(problemsWith("", t.nonEmptyString)).toEqual(["$: expected a non-empty string, got an empty string"]);
    expect(problemsWith("  ", t.nonEmptyString)).toHaveLength(1);
    expect(problemsWith("x", t.nonEmptyString)).toEqual([]);
  });

  test("extra keys are ignored: a wider server payload must not break the app", () => {
    expect(problemsWith({ id: "a", added: 1 }, t.object({ id: t.string }))).toEqual([]);
  });

  test("expectShape throws ONE error naming the call, every problem, and the response", () => {
    expect(() => expectShape({ id: 1, name: null }, t.object({ id: t.string, name: t.string }), "GET /thing")).toThrow(
      /GET \/thing[\s\S]*\$\.id: expected string, got number[\s\S]*\$\.name: expected string, got null[\s\S]*response:/,
    );
    expect(() => expectShape({ id: "a" }, t.object({ id: t.string }), "GET /thing")).not.toThrow();
  });

  test("keysFound / assertNoKeys find a forbidden key at any depth, arrays included", () => {
    const payload = { a: { b: [{ deliveryOtp: "1234" }] }, storageKey: "x" };
    expect(keysFound(payload, ["deliveryOtp", "storageKey"])).toEqual(["$.a.b[0].deliveryOtp", "$.storageKey"]);
    expect(() => assertNoKeys(payload, ["deliveryOtp"], "export")).toThrow(/export: .* \$\.a\.b\[0\]\.deliveryOtp/);
    expect(() => assertNoKeys({ a: 1 }, ["deliveryOtp"], "export")).not.toThrow();
    expect(keysFound(null, ["x"])).toEqual([]);
    expect(keysFound("str", ["x"])).toEqual([]);
  });
});
