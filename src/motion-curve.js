// Cubic-bezier timing for the bottle pickup/return motion: [x1, y1, x2, y2] with every
// control point normalized to 0..1. Allocation free so render loops can sample freely.

const NEWTON_ITERATIONS = 4;
const NEWTON_TOLERANCE = 1e-7;
const BISECTION_ITERATIONS = 30;
const BISECTION_TOLERANCE = 1e-9;

function bezierValue(t, p1, p2) {
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * p1 + 3 * inverse * t * t * p2 + t * t * t;
}

function bezierSlope(t, p1, p2) {
  const inverse = 1 - t;
  return 3 * inverse * inverse * p1 + 6 * inverse * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

// Bounded control points make X(t) monotonic, so Newton with a bisection fallback
// always converges, including flat spots such as [1, 1, 1, 1].
function solveBezierProgress(x, x1, x2) {
  // Canonical smoothstep has X(t) = t; skip the root finder for the shipped default.
  if (x1 === 1 / 3 && x2 === 2 / 3) return x;
  let t = x;
  for (let i = 0; i < NEWTON_ITERATIONS; i++) {
    const error = bezierValue(t, x1, x2) - x;
    if (Math.abs(error) <= NEWTON_TOLERANCE) return t;
    const slope = bezierSlope(t, x1, x2);
    if (!(Math.abs(slope) > 1e-6)) break;
    const next = t - error / slope;
    if (!(next >= 0 && next <= 1)) break;
    t = next;
  }
  let low = 0;
  let high = 1;
  t = x;
  for (let i = 0; i < BISECTION_ITERATIONS; i++) {
    const value = bezierValue(t, x1, x2);
    if (Math.abs(value - x) <= BISECTION_TOLERANCE) return t;
    if (value < x) low = t;
    else high = t;
    t = (low + high) / 2;
  }
  return t;
}

// Eased progress within [start, end]: exactly 0 before and 1 after the window.
export function motionPhase(progress, start, end, curve) {
  const span = end - start;
  if (!(span > 0)) return progress >= end ? 1 : 0;
  const time = (progress - start) / span;
  if (!(time > 0)) return 0;
  if (time >= 1) return 1;
  const value = bezierValue(solveBezierProgress(time, curve[0], curve[2]), curve[1], curve[3]);
  if (!(value > 0)) return 0;
  return value >= 1 ? 1 : value;
}
