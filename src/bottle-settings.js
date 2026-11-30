// Canonical renderer settings shared by the viewer, cellar scene, bottle model, and desktop workbench.
// The desktop studio owns the sole live settings object; renderers read these defaults instead of
// defining their own motion/liquid configuration.
const SMOOTHSTEP_CURVE = Object.freeze([1 / 3, 0, 2 / 3, 1]);

export const MOTION_PHASES = Object.freeze([
  Object.freeze({ id: 'lift', label: 'Lift' }),
  Object.freeze({ id: 'pull', label: 'Pullout' }),
  Object.freeze({ id: 'travel', label: 'Travel' }),
  Object.freeze({ id: 'settle', label: 'Settle' }),
]);

// Each phase owns duration and curve. Totals and normalized endpoints are always derived.
function createSteps(durations) {
  return Object.freeze({
    lift: Object.freeze({ duration: durations[0], curve: SMOOTHSTEP_CURVE }),
    pull: Object.freeze({ duration: durations[1], curve: SMOOTHSTEP_CURVE }),
    travel: Object.freeze({ duration: durations[2], curve: SMOOTHSTEP_CURVE }),
    settle: Object.freeze({ duration: durations[3], curve: SMOOTHSTEP_CURVE }),
  });
}

const ORIGINAL_STEPS = createSteps([144, 486, 954, 216]);
const QUICK_LIFT_STEPS = createSteps([72, 558, 954, 216]);

export const DEFAULT_BOTTLE_SETTINGS = Object.freeze({
  motion: Object.freeze({
    lift: 14,
    steps: QUICK_LIFT_STEPS,
  }),
  liquid: Object.freeze({
    enabled: false,
    fill: 0.62,
    viscosity: 0.3,
    slosh: 0.35,
  }),
});

// Presets carry steps only; applying one preserves the user's lift and liquid settings.
export const MOTION_PRESETS = Object.freeze([
  Object.freeze({ id: 'original', label: 'Original', steps: ORIGINAL_STEPS }),
  Object.freeze({ id: 'quick-lift', label: 'Quicker lift', steps: QUICK_LIFT_STEPS }),
]);

export const BOTTLE_MOTION_BOUNDS = Object.freeze({
  stepDuration: Object.freeze([20, 4000]),
  lift: Object.freeze([0, 16]),
});

export const BOTTLE_LIQUID_BOUNDS = Object.freeze({
  fill: Object.freeze([0.15, 0.95]),
  viscosity: Object.freeze([0, 1]),
  slosh: Object.freeze([0, 1]),
});

// Derived timing for renderers: normalized phase boundaries and total duration come from the steps.
export function getMotionTiming(motion) {
  const steps = motion.steps;
  const liftDuration = steps.lift.duration;
  const pullDuration = steps.pull.duration;
  const travelDuration = steps.travel.duration;
  const settleDuration = steps.settle.duration;
  const duration = liftDuration + pullDuration + travelDuration + settleDuration;
  return {
    duration,
    liftEnd: liftDuration / duration,
    pullEnd: (liftDuration + pullDuration) / duration,
    settleStart: (liftDuration + pullDuration + travelDuration) / duration,
    curves: {
      lift: steps.lift.curve,
      pull: steps.pull.curve,
      travel: steps.travel.curve,
      settle: steps.settle.curve,
    },
  };
}

const clamp = ([min, max], value, fallback) => {
  const number = Number(value);
  return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
};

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

const clampStep = (step, fallback) => ({
  duration: clamp(BOTTLE_MOTION_BOUNDS.stepDuration, step?.duration, fallback.duration),
  curve: clampCurve(step?.curve, fallback.curve),
});

export function clampBottleSettings(settings) {
  const motion = settings?.motion ?? {};
  const liquid = settings?.liquid ?? {};
  const steps = motion.steps ?? {};
  const defaultSteps = DEFAULT_BOTTLE_SETTINGS.motion.steps;
  return {
    motion: {
      lift: clamp(BOTTLE_MOTION_BOUNDS.lift, motion.lift, DEFAULT_BOTTLE_SETTINGS.motion.lift),
      steps: {
        lift: clampStep(steps.lift, defaultSteps.lift),
        pull: clampStep(steps.pull, defaultSteps.pull),
        travel: clampStep(steps.travel, defaultSteps.travel),
        settle: clampStep(steps.settle, defaultSteps.settle),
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

// The clamp is the single boundary: it always returns a fresh object with fresh step curves.
export function copyBottleSettings(settings = DEFAULT_BOTTLE_SETTINGS) {
  return clampBottleSettings(settings);
}
