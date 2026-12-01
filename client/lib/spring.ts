/**
 * One frame of a spring, in Apple's two numbers (WWDC 2018, "Designing
 * Fluid Interfaces") rather than mass and stiffness: `response` is roughly
 * how long it takes to get there, in seconds, and `damping` 1 is critically
 * damped — it arrives without overshooting. Below 1 it bounces, which only
 * suits motion the user threw.
 *
 * A spring moves on from where it is at the speed it already has, so a new
 * target mid-flight bends the path instead of restarting it from rest (what
 * a CSS transition does). That is the whole reason to step one by hand.
 *
 * Plain maths: `client/lib` is shared with the native app.
 */
export interface Spring {
  at: number;
  velocity: number;
}

export function stepSpring(s: Spring, target: number, dt: number, response = 0.45, damping = 1): Spring {
  const w = (2 * Math.PI) / response;
  const velocity = s.velocity + (w * w * (target - s.at) - 2 * damping * w * s.velocity) * dt;
  return { at: s.at + velocity * dt, velocity };
}
