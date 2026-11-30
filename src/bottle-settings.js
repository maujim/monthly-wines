// Canonical renderer settings shared by the viewer, cellar scene, bottle model, and desktop workbench.
// The desktop studio owns the sole live settings object; renderers read these defaults instead of
// defining their own motion/liquid configuration.
const SMOOTHSTEP_CURVE = Object.freeze([1 / 3, 0, 2 / 3, 1]);

export const MOTION_PHASES = Object.freeze([
  Object.freeze({ id: 'lift', label: 'Lift' }),
  Object.freeze({ id: 'pull', label: 'Pull' }),
  Object.freeze({ id: 'travel', label: 'Travel' }),
  Object.freeze({ id: 'settle', label: 'Settle' }),
]);

export const DEFAULT_BOTTLE_SETTINGS = Object.freeze({
  motion: Object.freeze({
    duration: 1800,
    pullEnd: 0.35,
    settleStart: 0.88,
    lift: 14,
    // CSS cubic-bezier [x1, y1, x2, y2]; this default is exactly smoothstep.
    curves: Object.freeze({
      lift: SMOOTHSTEP_CURVE,
      pull: SMOOTHSTEP_CURVE,
      travel: SMOOTHSTEP_CURVE,
      settle: SMOOTHSTEP_CURVE,
    }),
  }),
  liquid: Object.freeze({
    enabled: false,
    fill: 0.62,
    viscosity: 0.3,
    slosh: 0.35,
  }),
});

export const BOTTLE_MOTION_BOUNDS = Object.freeze({
  duration: Object.freeze([600, 4000]),
  pullEnd: Object.freeze([0.15, 0.55]),
  settleStart: Object.freeze([0.65, 0.95]),
  lift: Object.freeze([0, 16]),
});

export const BOTTLE_LIQUID_BOUNDS = Object.freeze({
  fill: Object.freeze([0.15, 0.95]),
  viscosity: Object.freeze([0, 1]),
  slosh: Object.freeze([0, 1]),
});

const clampCurveComponent = (value, fallback) => {
  const number = Number(value);
  return Math.min(1, Math.max(0, Number.isFinite(number) ? number : fallback));
};

// Bounded control points keep each phase monotonic: no overshoot or reversed ordering.
const clampCurve = (curve, fallback) => {
  const source = Array.isArray(curve) && curve.length === 4 ? curve : fallback;
  return [
    clampCurveComponent(source[0], fallback[0]),
    clampCurveComponent(source[1], fallback[1]),
    clampCurveComponent(source[2], fallback[2]),
    clampCurveComponent(source[3], fallback[3]),
  ];
};

export function clampBottleSettings(settings) {
  const motion = settings?.motion ?? {};
  const liquid = settings?.liquid ?? {};
  const curves = motion.curves ?? {};
  const defaultCurves = DEFAULT_BOTTLE_SETTINGS.motion.curves;
  const clamp = ([min, max], value, fallback) => {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
  };
  return {
    motion: {
      duration: clamp(BOTTLE_MOTION_BOUNDS.duration, motion.duration, DEFAULT_BOTTLE_SETTINGS.motion.duration),
      pullEnd: clamp(BOTTLE_MOTION_BOUNDS.pullEnd, motion.pullEnd, DEFAULT_BOTTLE_SETTINGS.motion.pullEnd),
      settleStart: clamp(BOTTLE_MOTION_BOUNDS.settleStart, motion.settleStart, DEFAULT_BOTTLE_SETTINGS.motion.settleStart),
      lift: clamp(BOTTLE_MOTION_BOUNDS.lift, motion.lift, DEFAULT_BOTTLE_SETTINGS.motion.lift),
      curves: {
        lift: clampCurve(curves.lift, defaultCurves.lift),
        pull: clampCurve(curves.pull, defaultCurves.pull),
        travel: clampCurve(curves.travel, defaultCurves.travel),
        settle: clampCurve(curves.settle, defaultCurves.settle),
      },
    },
    liquid: {
      enabled: Boolean(liquid.enabled ?? DEFAULT_BOTTLE_SETTINGS.liquid.enabled),
      fill: clamp(BOTTLE_LIQUID_BOUNDS.fill, liquid.fill, DEFAULT_BOTTLE_SETTINGS.liquid.fill),
      viscosity: clamp(BOTTLE_LIQUID_BOUNDS.viscosity, liquid.viscosity, DEFAULT_BOTTLE_SETTINGS.liquid.viscosity),
      slosh: clamp(BOTTLE_LIQUID_BOUNDS.slosh, liquid.slosh, DEFAULT_BOTTLE_SETTINGS.liquid.slosh),
    },
  };
}

// The clamp is the single boundary: it always returns a fresh object with fresh curve arrays.
export function copyBottleSettings(settings = DEFAULT_BOTTLE_SETTINGS) {
  return clampBottleSettings(settings);
}
