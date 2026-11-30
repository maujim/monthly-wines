import * as THREE from 'three';
import { DEFAULT_BOTTLE_SETTINGS, getMotionTiming } from './bottle-settings';
import { createBottleLiquid } from './bottle-liquid';
import { motionPhase } from './motion-curve';

export const BOTTLE_FRAME = { width: 440, height: 520, aboveBase: 430 };
// Legacy arch API for App: derived from the default steps, never separately maintained.
const DEFAULT_TIMING = getMotionTiming(DEFAULT_BOTTLE_SETTINGS.motion);
export const BOTTLE_TRANSITION = Object.freeze({
  openingDuration: DEFAULT_TIMING.duration,
  pullEnd: DEFAULT_TIMING.pullEnd,
  settleStart: DEFAULT_TIMING.settleStart,
});
export const BOTTLE_DIMENSIONS = { radius: 55.35, height: 378 };

// Flights own their timing: deep-copy derived bounds and curves so live edits apply to the next run.
function snapshotMotion(motion) {
  const timing = getMotionTiming(motion);
  return {
    duration: timing.duration,
    liftEnd: timing.liftEnd,
    pullEnd: timing.pullEnd,
    settleStart: timing.settleStart,
    lift: motion.lift,
    curves: {
      lift: [...timing.curves.lift],
      pull: [...timing.curves.pull],
      travel: [...timing.curves.travel],
      settle: [...timing.curves.settle],
    },
  };
}

const BACK_REVEAL_ANGULAR_SPEED = Math.PI;
const BACK_REVEAL_ANGULAR_TOLERANCE = 1e-6;
const BACK_REVEAL_SPIN_DURATION = 2400;
const BACK_REVEAL_SPIN_TURNS = 3;
const BACK_REVEAL_SPIN_ANGLE = BACK_REVEAL_SPIN_TURNS * Math.PI * 2;

function wrapText(context, text, x, y, width, lineHeight) {
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > width) {
      context.fillText(line, x, y);
      y += lineHeight;
      line = word;
    } else line = candidate;
  }
  if (line) context.fillText(line, x, y);
  return y + lineHeight;
}

function labelCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 672;
  return canvas;
}

function paintFront(canvas, wine, art) {
  const context = canvas.getContext('2d');
  context.fillStyle = '#f7eed7';
  context.fillRect(0, 0, 400, 672);
  if (art) context.drawImage(art, 0, 0, 400, 468);
  else {
    context.fillStyle = wine.label.colors[0];
    context.fillRect(0, 0, 400, 468);
  }
  context.fillStyle = '#302c26';
  context.textAlign = 'center';
  context.font = '40px Georgia';
  wrapText(context, wine.name, 200, 548, 360, 43);
  context.font = '20px sans-serif';
  context.fillText('750 ml', 200, 628);
}

function paintBack(canvas, wine) {
  const context = canvas.getContext('2d');
  context.fillStyle = '#f7eed7';
  context.fillRect(0, 0, 400, 672);
  context.textAlign = 'center';
  context.fillStyle = '#302c26';
  context.font = '24px Georgia';
  let y = wrapText(context, wine.description, 200, 46, 328, 32);
  const star = y => {
    context.strokeStyle = '#8f754b';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let spoke = 0; spoke < 8; spoke++) {
      const angle = spoke * Math.PI / 4;
      context.moveTo(200 + Math.cos(angle) * 4, y + 18 + Math.sin(angle) * 4);
      context.lineTo(200 + Math.cos(angle) * 14, y + 18 + Math.sin(angle) * 14);
    }
    context.stroke();
    return y + 64;
  };
  y = star(y);
  context.font = 'italic 24px Georgia';
  y = wrapText(context, wine.tastingNote, 200, y, 328, 32);
  y = star(y);
  context.font = '24px Georgia';
  for (const [name, value] of [['Style', wine.style], ['Region', wine.region], ['Vintage', wine.vintage]]) {
    if (!value) continue;
    y = wrapText(context, `${name}: ${value}`, 200, y, 328, 32) + 8;
  }
}

function artworkSource(artwork) {
  if (!artwork) return null;
  if (artwork instanceof HTMLCanvasElement) return artwork;
  return artwork.querySelector?.('canvas') ?? null;
}

function liveArtworkSource(artwork) {
  if (!artwork || artwork instanceof HTMLCanvasElement) return null;
  return artworkSource(artwork);
}

function paintBackArtwork(canvas, art) {
  if (!art || !art.width) return;
  const stripHeight = Math.round(canvas.height * 0.1);
  const cropHeight = art.width * stripHeight / canvas.width;
  canvas.getContext('2d').drawImage(art, 0, art.height - cropHeight, art.width, cropHeight, 0, canvas.height - stripHeight, canvas.width, stripHeight);
}

// Stored tilt endpoint around the base pivot: negative lays the neck inward (base facing out).
export const BOTTLE_PARKED_TILT = { base: -Math.PI / 2, neck: Math.PI / 2 };

export function createBottleModel({ wine, revealed, reducedMotion, motion = 'parked', artwork, anisotropy = 1, externalTravel = false, orientation = 'base', settings: initialSettings }) {
  let settings = initialSettings ?? DEFAULT_BOTTLE_SETTINGS;
  let activeMotion = snapshotMotion(settings.motion);
  let rotationObserver = null;
  let liquidEffect = null;
  let currentArtwork = artwork;
  const bottle = new THREE.Group();
  const lean = new THREE.Group();
  lean.position.y = 190;
  const turntable = new THREE.Group();
  const model = new THREE.Group();
  model.position.y = -190;
  turntable.add(model);
  lean.add(turntable);
  bottle.add(lean);
  const geometries = [];
  const materials = [];
  function mesh(geometry, material) {
    geometries.push(geometry);
    materials.push(material);
    const object = new THREE.Mesh(geometry, material);
    model.add(object);
    return object;
  }

  const profile = [[0, 10], [20, 8], [43, 2], [51, 2], [54.7, 7], [55, 18], [55, 216], [54.5, 230], [51, 243], [42, 258], [28, 280], [19, 296], [17.5, 307], [17.5, 369], [19, 372], [19, 378], [0, 378]];
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const geometry = new THREE.LatheGeometry(curve.getPoints(180).map(p => new THREE.Vector2(Math.max(0, p.x), p.y)), 128);
  geometry.computeVertexNormals();
  const glassMaterial = new THREE.MeshPhysicalMaterial({ color: '#30391e', roughness: 0.3, metalness: 0, transmission: 0.12, thickness: 5, ior: 1.5, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.5, attenuationColor: new THREE.Color('#263015'), attenuationDistance: 40 });
  mesh(geometry, glassMaterial);
  function applyLiquidAppearance() {
    const enabled = settings.liquid.enabled;
    // The stage is rendered onto a transparent canvas with no scene background, so the
    // transmission pass samples a cleared (black) buffer. Raising transmission to make the
    // glass see-through therefore darkened the whole bottle to near black. Use ordinary
    // alpha blending to reveal the contained liquid instead; the default, mostly opaque
    // bottle keeps its exact glass material values.
    glassMaterial.transmission = enabled ? 0 : 0.12;
    glassMaterial.transparent = enabled;
    glassMaterial.opacity = enabled ? 0.55 : 1;
    glassMaterial.depthWrite = !enabled;
    glassMaterial.roughness = enabled ? 0.22 : 0.3;
    glassMaterial.envMapIntensity = enabled ? 1 : 0.5;
    glassMaterial.needsUpdate = true;
  }
  applyLiquidAppearance();
  // Molded heel knurling: one instanced draw call for the small glass ribs.
  const ribGeometry = new THREE.SphereGeometry(1, 8, 6);
  const ribMaterial = new THREE.MeshStandardMaterial({ color: '#394225', roughness: 0.35, metalness: 0 });
  geometries.push(ribGeometry);
  materials.push(ribMaterial);
  const ribs = new THREE.InstancedMesh(ribGeometry, ribMaterial, 96);
  const ribPose = new THREE.Object3D();
  for (let i = 0; i < 96; i++) {
    const angle = i / 96 * Math.PI * 2;
    ribPose.position.set(Math.sin(angle) * 53.8, 6.5, Math.cos(angle) * 53.8);
    ribPose.rotation.y = angle;
    ribPose.scale.set(0.7, 3.2, 1.1);
    ribPose.updateMatrix();
    ribs.setMatrixAt(i, ribPose.matrix);
  }
  model.add(ribs);
  liquidEffect = createBottleLiquid({ container: model, settings });
  model.add(liquidEffect.object);
  const foil = mesh(new THREE.CylinderGeometry(19.4, 19.4, 44, 96), new THREE.MeshStandardMaterial({ color: '#3d3c2c', roughness: 0.48, metalness: 0.25 }));
  foil.position.y = 357;
  for (const y of [336, 375]) {
    const ring = mesh(new THREE.TorusGeometry(19.4, 0.65, 8, 96), new THREE.MeshStandardMaterial({ color: '#928365', roughness: 0.45, metalness: 0.35 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
  }

  let labels = [];
  function paintStaticLabels(art) {
    if (!labels.length) return;
    const [front, back] = labels;
    paintFront(front.canvas, wine, art);
    front.texture.needsUpdate = true;
    paintBack(back.canvas, wine);
    paintBackArtwork(back.canvas, art);
    back.texture.needsUpdate = true;
  }
  function createLabels(art) {
    if (labels.length) {
      paintStaticLabels(art);
      return;
    }
    labels = [
      { angle: -0.9 },
      { angle: Math.PI - 0.9 },
    ].map(({ angle }) => {
      const canvas = labelCanvas();
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, anisotropy);
      const label = mesh(
        new THREE.CylinderGeometry(BOTTLE_DIMENSIONS.radius, BOTTLE_DIMENSIONS.radius, 168, 96, 1, true, angle, 1.8),
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.FrontSide }),
      );
      label.position.y = 124;
      return { canvas, texture };
    });
    paintStaticLabels(art);
  }
  const initialArtwork = artworkSource(currentArtwork);
  if (revealed || initialArtwork) createLabels(initialArtwork);

  let parkedTilt = BOTTLE_PARKED_TILT[orientation] ?? BOTTLE_PARKED_TILT.base;
  let currentMotion = motion;
  let start = performance.now();
  let lastArt = -Infinity;
  const previousPointer = new THREE.Vector3();
  const nextPointer = new THREE.Vector3();
  const deltaRotation = new THREE.Quaternion();
  const localDelta = new THREE.Quaternion();
  const leanInverse = new THREE.Quaternion();
  let dragBounds = null;
  const verticalAxis = new THREE.Vector3(0, 1, 0);
  const backRotation = new THREE.Quaternion().setFromAxisAngle(verticalAxis, Math.PI);
  const revealStartRotation = new THREE.Quaternion();
  const revealSpinRotation = new THREE.Quaternion();
  const returnStartQuaternion = new THREE.Quaternion();
  const identityRotation = new THREE.Quaternion();
  const revealStartEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const revealEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const revealAxisDelta = new THREE.Vector3();
  const wrapAngle = angle => THREE.MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;
  const defaultLean = THREE.MathUtils.degToRad(10);
  let restingLean = defaultLean;
  let backReveal = null;
  const canRotate = () => currentMotion === 'open' && !backReveal;
  function finishBackReveal() {
    turntable.quaternion.copy(backRotation);
    restingLean = 0;
    bottle.rotation.x = 0;
    lean.rotation.z = 0;
    const completed = backReveal;
    backReveal = null;
    return completed;
  }
  function spherePoint(x, y, bounds, target) {
    const radius = Math.min(bounds.width, bounds.height) * 0.45;
    target.set((x - bounds.left - bounds.width / 2) / radius, -(y - bounds.top - bounds.height / 2) / radius, 0);
    const lengthSquared = target.lengthSq();
    if (lengthSquared > 1) target.normalize();
    else target.z = Math.sqrt(1 - lengthSquared);
  }
  function applyRotation(delta) {
    // Convert screen-space movement into the fixed lean's local coordinates.
    leanInverse.copy(lean.quaternion).invert();
    localDelta.copy(leanInverse).multiply(delta).multiply(lean.quaternion);
    turntable.quaternion.premultiply(localDelta).normalize();
    if (rotationObserver && delta.angleTo(identityRotation) > 1e-6) rotationObserver(delta);
  }
  function update(now) {
    let completed = null;
    if (backReveal) {
      const revealProgress = backReveal.duration === 0 ? 1 : Math.min(1, (now - backReveal.startedAt) / backReveal.duration);
      if (revealProgress === 1) completed = finishBackReveal();
      else if (backReveal.style === 'axis-steps') {
        // Fixed XYZ order: each component gets its own 200 ms, including zero deltas.
        const axisProgress = revealProgress * 3;
        revealEuler.set(
          revealStartEuler.x + revealAxisDelta.x * Math.min(axisProgress, 1),
          revealStartEuler.y + revealAxisDelta.y * THREE.MathUtils.clamp(axisProgress - 1, 0, 1),
          revealStartEuler.z + revealAxisDelta.z * THREE.MathUtils.clamp(axisProgress - 2, 0, 1),
          'XYZ',
        );
        turntable.quaternion.setFromEuler(revealEuler);
      } else if (backReveal.style === 'spin-loop') {
        // Slerp alone cannot encode extra revolutions, so premultiply a continuous
        // Y-axis spin that unwinds exactly at the end, leaving the aligned pose.
        const eased = revealProgress * revealProgress * (3 - 2 * revealProgress);
        revealSpinRotation.setFromAxisAngle(verticalAxis, BACK_REVEAL_SPIN_ANGLE * eased);
        turntable.quaternion.copy(revealStartRotation).slerp(backRotation, eased).premultiply(revealSpinRotation);
      } else turntable.quaternion.copy(revealStartRotation).slerp(backRotation, revealProgress);
    }
    const opening = currentMotion === 'opening';
    const closing = currentMotion === 'closing';
    const progress = THREE.MathUtils.clamp((now - start) / activeMotion.duration, 0, 1);
    const pathProgress = closing ? 1 - progress : progress;
    let tilt = 0;
    let pickup = 0;
    let tip = 0;
    let verticalLift = 0;
    if (currentMotion === 'parked') tilt = 1;
    else if (opening || closing) {
      // Pose depends only on pathProgress, so return retraces the opening exactly.
      const curves = activeMotion.curves;
      const lift = motionPhase(pathProgress, 0, activeMotion.liftEnd, curves.lift);
      const pull = motionPhase(pathProgress, activeMotion.liftEnd, activeMotion.pullEnd, curves.pull);
      const settle = motionPhase(pathProgress, activeMotion.settleStart, 1, curves.settle);
      const retract = 1 - settle;
      tip = motionPhase(pathProgress, activeMotion.pullEnd, activeMotion.settleStart, curves.travel);
      tilt = 1 - tip;
      pickup = pull * retract;
      verticalLift = lift * retract;
      if (closing) {
        // 1 - tip at the reverse-normalized path keeps asymmetric curves exactly reversible.
        turntable.quaternion.copy(returnStartQuaternion).slerp(identityRotation, 1 - tip);
      }
    }
    bottle.rotation.x = tilt * parkedTilt;
    // Orthographic depth needs a small geometric swell as the real bottle comes forward.
    const bank = pickup * Math.sin(Math.PI * tip);
    if (!externalTravel) {
      bottle.position.set(0, activeMotion.lift * verticalLift, 60 * pickup);
      bottle.scale.setScalar(1 + 0.07 * pickup);
    }
    bottle.rotation.y = 0.065 * bank;
    bottle.rotation.z = -0.035 * bank;
    lean.rotation.z = restingLean * (1 - tilt);
    lean.position.y = 190 + 8 * (1 - tilt);
    model.updateWorldMatrix(true, true);
    liquidEffect.update(now);
    const art = liveArtworkSource(currentArtwork);
    if (labels.length && art?.width && (!reducedMotion || lastArt === -Infinity) && now - lastArt >= 100) {
      const [front, back] = labels;
      paintFront(front.canvas, wine, art);
      front.texture.needsUpdate = true;
      paintBackArtwork(back.canvas, art);
      back.texture.needsUpdate = true;
      lastArt = now;
    }
    return completed ? () => completed.onComplete?.(performance.now() - completed.startedAt) : null;
  }

  return {
    object: bottle,
    geometryRoot: model,
    update,
    setRotationObserver(fn) {
      rotationObserver = typeof fn === 'function' ? fn : null;
    },
    setSettings(next) {
      settings = next ?? DEFAULT_BOTTLE_SETTINGS;
      applyLiquidAppearance();
      liquidEffect.setSettings(settings);
    },
    setArtwork(next) {
      const art = artworkSource(next);
      currentArtwork = next;
      if (!art) return;
      if (labels.length) paintStaticLabels(art);
      else createLabels(art);
      lastArt = -Infinity;
    },
    beginRotation(x, y, bounds) {
      if (!canRotate()) return;
      dragBounds = bounds;
      spherePoint(x, y, bounds, previousPointer);
    },
    rotateTo(x, y) {
      if (!dragBounds || !canRotate()) return;
      spherePoint(x, y, dragBounds, nextPointer);
      deltaRotation.setFromUnitVectors(previousPointer, nextPointer);
      applyRotation(deltaRotation);
      previousPointer.copy(nextPointer);
    },
    endRotation() { dragBounds = null; },
    rotateBy(x, y) {
      if (!canRotate()) return;
      const distance = Math.hypot(x, y);
      nextPointer.set(y, x, 0).normalize();
      deltaRotation.setFromAxisAngle(nextPointer, distance * 0.01);
      applyRotation(deltaRotation);
    },
    showBack(style, onComplete) {
      if (!canRotate()) return 'blocked';
      revealStartRotation.copy(lean.quaternion).multiply(turntable.quaternion);
      const angularError = revealStartRotation.angleTo(backRotation);
      if (angularError <= BACK_REVEAL_ANGULAR_TOLERANCE) return 'already-positioned';
      dragBounds = null;
      // Both groups share a pivot, so rebasing preserves the visible pose.
      turntable.quaternion.copy(revealStartRotation);
      restingLean = 0;
      lean.rotation.z = 0;
      if (style === 'axis-steps') {
        revealStartEuler.setFromQuaternion(revealStartRotation, 'XYZ');
        const x = wrapAngle(revealStartEuler.x);
        const y = Math.PI + wrapAngle(revealStartEuler.y - Math.PI);
        const z = wrapAngle(revealStartEuler.z);
        // XYZ (x, y, z) and (x + π, π - y, z + π) describe the same pose.
        // Choose the equivalent branch nearest (0, π, 0), avoiding half-turns at the back.
        const alternateX = wrapAngle(revealStartEuler.x + Math.PI);
        const alternateY = Math.PI + wrapAngle(-revealStartEuler.y);
        const alternateZ = wrapAngle(revealStartEuler.z + Math.PI);
        const distance = x * x + (y - Math.PI) ** 2 + z * z;
        const alternateDistance = alternateX * alternateX + (alternateY - Math.PI) ** 2 + alternateZ * alternateZ;
        if (alternateDistance < distance) revealStartEuler.set(alternateX, alternateY, alternateZ, 'XYZ');
        else revealStartEuler.set(x, y, z, 'XYZ');
        revealAxisDelta.set(-revealStartEuler.x, Math.PI - revealStartEuler.y, -revealStartEuler.z);
      }
      backReveal = {
        style,
        startedAt: performance.now(),
        duration: style === 'axis-steps' ? 600
          : style === 'spin-loop' ? BACK_REVEAL_SPIN_DURATION
            : angularError / BACK_REVEAL_ANGULAR_SPEED * 1000,
        onComplete,
      };
      return 'started';
    },
    resetRotation() {
      dragBounds = null;
      backReveal = null;
      restingLean = defaultLean;
      turntable.quaternion.identity();
    },
    setOrientation(value) {
      const next = BOTTLE_PARKED_TILT[value];
      if (next === undefined || next === parkedTilt) return;
      parkedTilt = next;
    },
    setMotion(value, now = performance.now()) {
      if (value === currentMotion) return;
      if (value === 'opening' || value === 'closing') activeMotion = snapshotMotion(settings.motion);
      if (value === 'closing') {
        backReveal = null;
        dragBounds = null;
        returnStartQuaternion.copy(lean.quaternion).multiply(turntable.quaternion);
        restingLean = defaultLean;
        lean.rotation.z = defaultLean;
        // L⁻¹(Lcurrent Tcurrent) preserves the rendered pose under the restored default lean.
        leanInverse.copy(lean.quaternion).invert();
        returnStartQuaternion.premultiply(leanInverse);
        turntable.quaternion.copy(returnStartQuaternion);
      }
      currentMotion = value;
      start = now;
    },
    dispose() {
      backReveal = null;
      dragBounds = null;
      geometries.forEach(item => item.dispose());
      materials.forEach(item => item.dispose());
      labels.forEach(({ texture }) => texture.dispose());
      ribs.dispose();
      liquidEffect.dispose();
    },
  };
}
