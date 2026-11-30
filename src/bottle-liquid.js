import * as THREE from 'three';
import { DEFAULT_BOTTLE_SETTINGS } from './bottle-settings';

/*
 * Contained liquid: an inner-bore lathe clipped by a world-horizontal free-surface plane,
 * plus a shader-clipped surface cap. Volume is preserved by projecting a fixed
 * area-weighted sample set onto local gravity and bisecting the plane offset; slosh is a
 * damped spring driven by the bottle's real world angular velocity. Bounded approximation,
 * not a fluid solver; update() allocates nothing.
 */

const TOP_Y = 352;
const FILL_HEIGHT_SCALE = 0.988;
const SURFACE_CENTROID_Y = 132;
const PROFILE_COUNT = 48;
const SAMPLE_LAYERS = 56;
const SAMPLE_DENSITY = 20;
const GOLDEN_ANGLE = 2.399963229728653;
const LAYER_PHASE = 0.7548776662466927;
const MAX_SLOSH_TILT = 0.5;
const CAP_SIZE = 560;
const CLIP_EPSILON = 0.02;
const NO_RAYCAST = () => {};

// Canonical inner bore: ~51 radius body, tapered shoulder, ~15.5 neck. Not the outer wall.
const CANONICAL_INNER_PROFILE = [
  [0, 12],
  [51, 20],
  [51, 212],
  [50.5, 230],
  [47.5, 243],
  [38.5, 258],
  [25.5, 280],
  [16.5, 296],
  [15.5, 307],
  [15.5, TOP_Y],
];

const PROFILE_FLOOR = CANONICAL_INNER_PROFILE[0][1];
const PROFILE_TOP = CANONICAL_INNER_PROFILE[CANONICAL_INNER_PROFILE.length - 1][1];
const PROFILE_TABLE = buildProfileTable(PROFILE_FLOOR, PROFILE_TOP);
const radiusAt = y => bandRadiusAt(PROFILE_TABLE, PROFILE_FLOOR, PROFILE_TOP, y);

const WORLD_DOWN = new THREE.Vector3(0, -1, 0);
const PLANE_FORWARD = new THREE.Vector3(0, 0, 1);

function radiusFromProfile(y) {
  const profile = CANONICAL_INNER_PROFILE;
  if (y < profile[0][1] || y > profile[profile.length - 1][1]) return 0;
  for (let i = 1; i < profile.length; i++) {
    const previous = profile[i - 1];
    const next = profile[i];
    if (y <= next[1]) {
      if (next[1] <= previous[1]) return Math.max(previous[0], next[0]);
      const t = (y - previous[1]) / (next[1] - previous[1]);
      return previous[0] + (next[0] - previous[0]) * t;
    }
  }
  return 0;
}

function bandRadiusAt(table, floor, top, y) {
  if (y < floor || y > top) return 0;
  const scaled = (y - floor) / (top - floor) * (PROFILE_COUNT - 1);
  const index = Math.min(PROFILE_COUNT - 2, Math.floor(scaled));
  const t = scaled - index;
  return table[index] + (table[index + 1] - table[index]) * t;
}

function buildProfileTable(floor, top) {
  const table = new Float32Array(PROFILE_COUNT);
  for (let i = 0; i < PROFILE_COUNT; i++) {
    const y = floor + (top - floor) * (i / (PROFILE_COUNT - 1));
    table[i] = radiusFromProfile(y);
  }
  return table;
}

function integrateVolume(radiusAt, floor, top) {
  const step = 1.5;
  let volume = 0;
  for (let y = floor; y < top; y += step) {
    const next = Math.min(top, y + step);
    const radius = radiusAt((y + next) * 0.5);
    volume += Math.PI * radius * radius * (next - y);
  }
  return volume;
}

function buildSamples(radiusAt, floor, top) {
  const count = SAMPLE_LAYERS;
  const step = (top - floor) / count;
  const positions = [];
  const weights = [];
  for (let layer = 0; layer < count; layer++) {
    const y = floor + (layer + 0.5) * step;
    const radius = radiusAt(y);
    if (radius <= 0.5) continue;
    // Area-uniform points on each disc keep a bounded, deterministic sample set.
    const points = Math.max(3, Math.round(SAMPLE_DENSITY * radius / 51));
    const area = Math.PI * radius * radius;
    const weight = area * step / points;
    for (let point = 0; point < points; point++) {
      const angle = point * GOLDEN_ANGLE + layer * LAYER_PHASE;
      const ring = radius * Math.sqrt((point + 0.5) / points);
      positions.push(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
      weights.push(weight);
    }
  }
  return {
    positions: Float32Array.from(positions),
    weights: Float32Array.from(weights),
    count: weights.length,
  };
}

export function createBottleLiquid({ container, settings = DEFAULT_BOTTLE_SETTINGS } = {}) {
  if (!container) throw new Error('createBottleLiquid requires a container object');

  const floor = PROFILE_FLOOR;
  const top = PROFILE_TOP;

  const samples = buildSamples(radiusAt, floor, top);
  const heights = new Float32Array(samples.count);
  let totalSampleWeight = 0;
  for (let i = 0; i < samples.count; i++) totalSampleWeight += samples.weights[i];
  const totalVolume = integrateVolume(radiusAt, floor, top);

  let { enabled, fill, viscosity, slosh } = settings.liquid;

  // ---- meshes -------------------------------------------------------------------------
  const group = new THREE.Group();
  group.name = 'bottle-liquid';
  group.matrixAutoUpdate = false;
  group.matrix.identity();

  // Disabled path reproduces the previous fixed cylinder so the default view is unchanged.
  const legacyGeometry = new THREE.CylinderGeometry(52, 52, 213, 96);
  const legacyMaterial = new THREE.MeshPhysicalMaterial({
    color: '#252b13',
    roughness: 0.24,
    metalness: 0,
    clearcoat: 0.5,
  });
  const legacy = new THREE.Mesh(legacyGeometry, legacyMaterial);
  legacy.name = 'bottle-liquid-legacy';
  legacy.position.y = 114;
  legacy.raycast = NO_RAYCAST;
  group.add(legacy);

  const lathePoints = [new THREE.Vector2(0, floor)];
  const steps = Math.max(24, Math.ceil((top - floor) / 1.5));
  for (let i = 1; i < steps; i++) {
    const y = floor + (top - floor) * (i / steps);
    lathePoints.push(new THREE.Vector2(Math.max(0.01, radiusAt(y)), y));
  }
  lathePoints.push(new THREE.Vector2(Math.max(0.01, radiusAt(top)), top));
  lathePoints.push(new THREE.Vector2(0, top));
  const volumeGeometry = new THREE.LatheGeometry(lathePoints, 64);

  const surfaceNormalUniform = { value: new THREE.Vector3(0, 1, 0) };
  const surfaceConstantUniform = { value: 0 };

  const volumeMaterial = new THREE.MeshPhysicalMaterial({
    color: '#262b14',
    roughness: 0.2,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.18,
    side: THREE.DoubleSide,
  });
  volumeMaterial.onBeforeCompile = shader => {
    shader.uniforms.uSurfaceNormal = surfaceNormalUniform;
    shader.uniforms.uSurfaceConstant = surfaceConstantUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLiquidWorldPosition;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n\tvLiquidWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLiquidWorldPosition;\nuniform vec3 uSurfaceNormal;\nuniform float uSurfaceConstant;',
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
\tif (dot(vLiquidWorldPosition, uSurfaceNormal) + uSurfaceConstant > -${CLIP_EPSILON.toFixed(3)}) discard;`,
      );
  };
  const volume = new THREE.Mesh(volumeGeometry, volumeMaterial);
  volume.name = 'bottle-liquid-body';
  volume.raycast = NO_RAYCAST;
  group.add(volume);

  const capGeometry = new THREE.PlaneGeometry(CAP_SIZE, CAP_SIZE, 1, 1);
  const capMatrixUniform = { value: new THREE.Matrix4() };
  const profileUniform = { value: PROFILE_TABLE };
  const profileY0Uniform = { value: PROFILE_FLOOR };
  const profileY1Uniform = { value: PROFILE_TOP };

  const capMaterial = new THREE.MeshPhysicalMaterial({
    color: '#3b2a15',
    roughness: 0.06,
    metalness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 0.9,
    side: THREE.FrontSide,
  });
  capMaterial.onBeforeCompile = shader => {
    shader.uniforms.uCapMatrix = capMatrixUniform;
    shader.uniforms.uProfile = profileUniform;
    shader.uniforms.uProfileY0 = profileY0Uniform;
    shader.uniforms.uProfileY1 = profileY1Uniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform mat4 uCapMatrix;\nvarying vec3 vBottlePosition;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n\tvBottlePosition = (uCapMatrix * vec4(position, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBottlePosition;
uniform float uProfile[${PROFILE_COUNT}];
uniform float uProfileY0;
uniform float uProfileY1;
float bottleInnerRadius(float y) {
\tfloat span = max(uProfileY1 - uProfileY0, 0.0001);
\tfloat t = (y - uProfileY0) / span;
\tif (t < 0.0 || t > 1.0) return -1.0;
\tfloat scaled = clamp(t, 0.0, 1.0) * float(${PROFILE_COUNT - 1});
\tint index = int(floor(scaled));
\tint nextIndex = min(index + 1, ${PROFILE_COUNT - 1});
\treturn mix(uProfile[index], uProfile[nextIndex], scaled - float(index));
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
\tfloat boreRadius = bottleInnerRadius(vBottlePosition.y);
\tif (boreRadius <= 0.0) discard;
\tif (length(vBottlePosition.xz) > boreRadius - 0.15) discard;`,
      );
  };
  const cap = new THREE.Mesh(capGeometry, capMaterial);
  cap.name = 'bottle-liquid-surface';
  cap.raycast = NO_RAYCAST;
  group.add(cap);

  // ---- state --------------------------------------------------------------------------
  const samplePositions = samples.positions;
  const sampleWeights = samples.weights;
  const sampleCount = samples.count;

  let targetVolume = 0;
  let targetDirty = true;
  let disposed = false;

  let thresholdReady = false;
  let targetThreshold = 0;
  let smoothThreshold = 0;
  let lastGravity = new THREE.Vector3();

  let simulationReady = false;
  let lastTime = 0;
  let tiltX = 0;
  let tiltZ = 0;
  let tiltVelocityX = 0;
  let tiltVelocityZ = 0;

  const worldPosition = new THREE.Vector3();
  const worldScale = new THREE.Vector3();
  const worldQuaternion = new THREE.Quaternion();
  const worldInverse = new THREE.Quaternion();
  const previousQuaternion = new THREE.Quaternion();
  const deltaQuaternion = new THREE.Quaternion();
  const gravityLocal = new THREE.Vector3();
  const surfaceNormal = new THREE.Vector3(0, 1, 0);
  const centroid = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const capQuaternion = new THREE.Quaternion();
  const capPosition = new THREE.Vector3();

  function refreshTarget() {
    const surfaceY = floor + fill * (top - floor) * FILL_HEIGHT_SCALE;
    const wanted = integrateVolume(radiusAt, floor, surfaceY);
    const fraction = totalVolume > 0 ? THREE.MathUtils.clamp(wanted / totalVolume, 0, 1) : 0;
    targetVolume = totalSampleWeight * fraction;
    targetDirty = true;
  }

  function solveThreshold(gx, gy, gz) {
    let minimum = Infinity;
    let maximum = -Infinity;
    for (let i = 0, p = 0; i < sampleCount; i++, p += 3) {
      const value = samplePositions[p] * gx + samplePositions[p + 1] * gy + samplePositions[p + 2] * gz;
      heights[i] = value;
      if (value < minimum) minimum = value;
      if (value > maximum) maximum = value;
    }
    if (targetVolume <= 0) return maximum + 1;
    let lo = minimum;
    let hi = maximum;
    for (let iteration = 0; iteration < 26; iteration++) {
      const mid = (lo + hi) * 0.5;
      let sum = 0;
      for (let i = 0; i < sampleCount; i++) if (heights[i] >= mid) sum += sampleWeights[i];
      if (sum > targetVolume) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  function applyVisibility() {
    legacy.visible = !enabled;
    volume.visible = enabled;
    cap.visible = enabled;
  }

  function setSettings(settings) {
    if (disposed) return;
    const liquid = settings.liquid;
    const fillChanged = liquid.fill !== fill;
    const enabledChanged = liquid.enabled !== enabled;
    enabled = liquid.enabled;
    fill = liquid.fill;
    viscosity = liquid.viscosity;
    slosh = liquid.slosh;
    applyVisibility();
    if (fillChanged || enabledChanged) refreshTarget();
    if (enabledChanged) {
      simulationReady = false;
      thresholdReady = false;
      tiltX = 0;
      tiltZ = 0;
      tiltVelocityX = 0;
      tiltVelocityZ = 0;
    }
    if (!enabled) lastTime = 0;
  }

  function update(now) {
    if (disposed || !enabled) return;
    if (targetDirty) refreshTarget();

    const time = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
    container.updateWorldMatrix(true, false);
    container.matrixWorld.decompose(worldPosition, worldQuaternion, worldScale);
    const scale = Math.max(0.0001, (worldScale.x + worldScale.y + worldScale.z) / 3);

    if (!simulationReady) {
      previousQuaternion.copy(worldQuaternion);
      simulationReady = true;
      lastTime = time;
    }
    let dt = lastTime > 0 ? (time - lastTime) / 1000 : 0;
    lastTime = time;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;

    // World angular velocity of the bottle drives slosh; the surface still averages to
    // world-horizontal when the bottle is held still.
    worldInverse.copy(previousQuaternion).invert();
    deltaQuaternion.copy(worldQuaternion).multiply(worldInverse);
    if (deltaQuaternion.w < 0) {
      deltaQuaternion.set(-deltaQuaternion.x, -deltaQuaternion.y, -deltaQuaternion.z, -deltaQuaternion.w);
    }
    const sinHalf = Math.hypot(deltaQuaternion.x, deltaQuaternion.y, deltaQuaternion.z);
    let angularX = 0;
    let angularZ = 0;
    if (sinHalf > 1e-7 && dt > 1e-4) {
      const angle = 2 * Math.atan2(sinHalf, deltaQuaternion.w);
      const factor = angle / (sinHalf * dt);
      angularX = deltaQuaternion.x * factor;
      angularZ = deltaQuaternion.z * factor;
      const magnitude = Math.hypot(angularX, angularZ);
      if (magnitude > 40) {
        angularX *= 40 / magnitude;
        angularZ *= 40 / magnitude;
      }
    }
    previousQuaternion.copy(worldQuaternion);

    const gain = 0.9 * slosh * (1 - 0.45 * viscosity);
    const targetTiltX = THREE.MathUtils.clamp(angularZ * gain, -MAX_SLOSH_TILT, MAX_SLOSH_TILT);
    const targetTiltZ = THREE.MathUtils.clamp(-angularX * gain, -MAX_SLOSH_TILT, MAX_SLOSH_TILT);
    const stiffness = 32 + 30 * (1 - viscosity);
    const damping = 1.6 + 10 * viscosity;
    if (dt > 0) {
      tiltVelocityX += (targetTiltX - tiltX) * stiffness * dt;
      tiltVelocityZ += (targetTiltZ - tiltZ) * stiffness * dt;
      const decay = Math.exp(-damping * dt);
      tiltVelocityX *= decay;
      tiltVelocityZ *= decay;
      tiltX = THREE.MathUtils.clamp(tiltX + tiltVelocityX * dt, -MAX_SLOSH_TILT, MAX_SLOSH_TILT);
      tiltZ = THREE.MathUtils.clamp(tiltZ + tiltVelocityZ * dt, -MAX_SLOSH_TILT, MAX_SLOSH_TILT);
      tiltVelocityX = THREE.MathUtils.clamp(tiltVelocityX, -12, 12);
      tiltVelocityZ = THREE.MathUtils.clamp(tiltVelocityZ, -12, 12);
    }
    surfaceNormal.set(tiltX, 1, tiltZ).normalize();

    worldInverse.copy(worldQuaternion).invert();
    gravityLocal.copy(WORLD_DOWN).applyQuaternion(worldInverse);
    if (!thresholdReady || targetDirty || gravityLocal.dot(lastGravity) < 0.999995) {
      targetThreshold = solveThreshold(gravityLocal.x, gravityLocal.y, gravityLocal.z);
      lastGravity.copy(gravityLocal);
      targetDirty = false;
    }
    if (!thresholdReady) {
      smoothThreshold = targetThreshold;
      thresholdReady = true;
    } else if (dt > 0) {
      smoothThreshold += (targetThreshold - smoothThreshold) * (1 - Math.exp(-22 * dt));
    }

    // Free surface is horizontal in world space; its height falls out of the local
    // threshold: world surface Y = container translation Y - scale * threshold.
    const surfaceY = worldPosition.y - scale * smoothThreshold;
    centroid.set(0, SURFACE_CENTROID_Y, 0).applyMatrix4(container.matrixWorld);
    pivot.set(centroid.x, surfaceY, centroid.z);
    const constant = -surfaceNormal.dot(pivot);
    surfaceNormalUniform.value.copy(surfaceNormal);
    surfaceConstantUniform.value = constant;

    // The cap plane is a child of the container; convert its world pose to container-local
    // so the shader can clip it against the (also container-local) inner bore.
    capQuaternion.setFromUnitVectors(PLANE_FORWARD, surfaceNormal);
    cap.quaternion.copy(worldInverse).multiply(capQuaternion);
    capPosition.copy(pivot).sub(worldPosition).applyQuaternion(worldInverse).divideScalar(scale);
    cap.position.copy(capPosition);
    cap.updateMatrix();
    capMatrixUniform.value.copy(cap.matrix);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    group.clear();
    legacyGeometry.dispose();
    legacyMaterial.dispose();
    volumeGeometry.dispose();
    volumeMaterial.dispose();
    capGeometry.dispose();
    capMaterial.dispose();
  }

  applyVisibility();
  refreshTarget();

  return {
    object: group,
    update,
    setSettings,
    dispose,
  };
}
