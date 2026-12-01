import { stepSpring, type Spring } from "./spring";

const FRAME = 1 / 60;

describe("stepSpring", () => {
  it("settles on its target within about a second, without overshooting", () => {
    let s: Spring = { at: 42, velocity: 0 };
    let highest = s.at;
    for (let i = 0; i < 60; i++) {
      s = stepSpring(s, 63, FRAME);
      highest = Math.max(highest, s.at);
    }
    expect(s.at).toBeCloseTo(63, 1);
    expect(highest).toBeLessThanOrEqual(63.01);
  });

  it("is moving within the first frame — no slow start", () => {
    const s = stepSpring({ at: 42, velocity: 0 }, 63, FRAME);
    expect(s.at).toBeGreaterThan(42.1);
  });

  it("carries its momentum when the target turns round mid-flight", () => {
    let s: Spring = { at: 42, velocity: 0 };
    for (let i = 0; i < 8; i++) s = stepSpring(s, 63, FRAME);
    const turned = stepSpring(s, 24, FRAME);
    const fromRest = stepSpring({ at: s.at, velocity: 0 }, 24, FRAME);
    // The old direction still pulls for a moment: a curve, not a restart.
    expect(turned.velocity).toBeGreaterThan(fromRest.velocity);
    expect(turned.at).toBeGreaterThan(fromRest.at);
  });
});
