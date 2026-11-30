// Canonical renderer settings shared by the viewer, cellar scene, bottle model, and desktop workbench.
// The desktop studio owns the sole live settings object; renderers read these defaults instead of
// defining their own motion/liquid configuration.
export const DEFAULT_BOTTLE_SETTINGS = Object.freeze({
  motion: Object.freeze({
    duration: 1800,
    pullEnd: 0.35,
    settleStart: 0.88,
    lift: 14,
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

export function clampBottleSettings(settings) {
  const motion = settings?.motion ?? {};
  const liquid = settings?.liquid ?? {};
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
    },
    liquid: {
      enabled: Boolean(liquid.enabled ?? DEFAULT_BOTTLE_SETTINGS.liquid.enabled),
      fill: clamp(BOTTLE_LIQUID_BOUNDS.fill, liquid.fill, DEFAULT_BOTTLE_SETTINGS.liquid.fill),
      viscosity: clamp(BOTTLE_LIQUID_BOUNDS.viscosity, liquid.viscosity, DEFAULT_BOTTLE_SETTINGS.liquid.viscosity),
      slosh: clamp(BOTTLE_LIQUID_BOUNDS.slosh, liquid.slosh, DEFAULT_BOTTLE_SETTINGS.liquid.slosh),
    },
  };
}

export function copyBottleSettings(settings = DEFAULT_BOTTLE_SETTINGS) {
  return clampBottleSettings({
    motion: { ...settings.motion },
    liquid: { ...settings.liquid },
  });
}
