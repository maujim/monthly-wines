import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const BOTTLE_FRAME = { width: 440, height: 520, aboveBase: 430 };
export const BOTTLE_TRANSITION = { openingDuration: 1800, pullEnd: 0.35, settleStart: 0.88 };

const BACK_REVEAL_ANGULAR_SPEED = Math.PI;
const BACK_REVEAL_ANGULAR_TOLERANCE = 1e-6;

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
    context.fillStyle = '#8f754b';
    context.font = '48px Georgia';
    context.fillText('✳', 200, y + 31);
    context.fillStyle = '#302c26';
    return y + 64;
  };
  y = star(y);
  context.font = 'italic 24px Georgia';
  y = wrapText(context, wine.tastingNote, 200, y, 328, 32);
  y = star(y);
  context.font = '26px Georgia';
  for (const [name, value] of [['Style', wine.style], ['Region', wine.region], ['Vintage', wine.vintage]]) {
    if (!value) continue;
    context.textAlign = 'left';
    context.fillStyle = '#8f754b';
    context.fillText(name, 30, y);
    context.textAlign = 'right';
    context.fillStyle = '#302c26';
    context.fillText(value, 370, y, 255);
    y += 39;
  }
}

export function createBottleScene(host, { wine, revealed, reducedMotion, motion, artwork }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(BOTTLE_FRAME.width, BOTTLE_FRAME.height);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-BOTTLE_FRAME.width / 2, BOTTLE_FRAME.width / 2, BOTTLE_FRAME.aboveBase, BOTTLE_FRAME.aboveBase - BOTTLE_FRAME.height, 1, 2000);
  camera.position.z = 800;
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentMap = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentMap.texture;
  scene.environmentIntensity = 0.4;
  environment.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfff6df, 0x423f27, 1.1));
  const key = new THREE.DirectionalLight(0xfff5de, 0.9);
  key.position.set(-150, 280, 350);
  scene.add(key);

  const bottle = new THREE.Group();
  const lean = new THREE.Group();
  lean.position.y = 190;
  const turntable = new THREE.Group();
  const model = new THREE.Group();
  model.position.y = -190;
  turntable.add(model);
  lean.add(turntable);
  bottle.add(lean);
  scene.add(bottle);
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
  mesh(geometry, new THREE.MeshPhysicalMaterial({ color: '#30391e', roughness: 0.3, metalness: 0, transmission: 0.12, thickness: 5, ior: 1.5, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.5, attenuationColor: new THREE.Color('#263015'), attenuationDistance: 40 }));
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
  const liquid = mesh(new THREE.CylinderGeometry(52, 52, 213, 96), new THREE.MeshPhysicalMaterial({ color: '#252b13', roughness: 0.24, metalness: 0, clearcoat: 0.5 }));
  liquid.position.y = 114;
  const foil = mesh(new THREE.CylinderGeometry(19.4, 19.4, 44, 96), new THREE.MeshStandardMaterial({ color: '#3d3c2c', roughness: 0.48, metalness: 0.25 }));
  foil.position.y = 357;
  for (const y of [336, 375]) {
    const ring = mesh(new THREE.TorusGeometry(19.4, 0.65, 8, 96), new THREE.MeshStandardMaterial({ color: '#928365', roughness: 0.45, metalness: 0.35 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
  }

  const labels = revealed ? [
    { angle: -0.9, paint: paintFront },
    { angle: Math.PI - 0.9, paint: paintBack },
  ].map(({ angle, paint }) => {
    const canvas = labelCanvas();
    paint(canvas, wine);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const label = mesh(
      new THREE.CylinderGeometry(55.35, 55.35, 168, 96, 1, true, angle, 1.8),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.FrontSide }),
    );
    label.position.y = 124;
    return { canvas, texture };
  }) : [];

  let frame;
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
  }
  const draw = now => {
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
      } else turntable.quaternion.copy(revealStartRotation).slerp(backRotation, revealProgress);
    }
    const opening = currentMotion === 'opening';
    const closing = currentMotion === 'closing';
    const progress = THREE.MathUtils.clamp((now - start) / BOTTLE_TRANSITION.openingDuration, 0, 1);
    const pathProgress = closing ? 1 - progress : progress;
    let tilt = 0;
    let pickup = 0;
    let tip = 0;
    if (currentMotion === 'parked') tilt = 1;
    else if (opening || closing) {
      // Clear the shelf horizontally before tipping; leave the final beat for settling.
      tip = THREE.MathUtils.smoothstep(pathProgress, BOTTLE_TRANSITION.pullEnd, BOTTLE_TRANSITION.settleStart);
      tilt = 1 - tip;
      pickup = THREE.MathUtils.smoothstep(pathProgress, 0, BOTTLE_TRANSITION.pullEnd)
        * (1 - THREE.MathUtils.smoothstep(pathProgress, BOTTLE_TRANSITION.settleStart, 1));
      if (closing) turntable.quaternion.copy(returnStartQuaternion).slerp(identityRotation,
        THREE.MathUtils.smoothstep(progress, 1 - BOTTLE_TRANSITION.settleStart, 1 - BOTTLE_TRANSITION.pullEnd));
    }
    bottle.rotation.x = -tilt * Math.PI / 2;
    // Orthographic depth needs a small geometric swell as the real bottle comes forward.
    const bank = pickup * Math.sin(Math.PI * tip);
    bottle.position.set(0, 14 * pickup, 60 * pickup);
    bottle.scale.setScalar(1 + 0.07 * pickup);
    bottle.rotation.y = 0.065 * bank;
    bottle.rotation.z = -0.035 * bank;
    lean.rotation.z = restingLean * (1 - tilt);
    lean.position.y = 190 + 8 * (1 - tilt);
    const art = artwork?.querySelector('canvas');
    if (labels.length && art && art.width && (!reducedMotion || lastArt === -Infinity) && now - lastArt >= 100) {
      const [front, back] = labels;
      paintFront(front.canvas, wine, art);
      front.texture.needsUpdate = true;
      const stripHeight = Math.round(back.canvas.height * 0.1);
      const cropHeight = art.width * stripHeight / back.canvas.width;
      back.canvas.getContext('2d').drawImage(art, 0, art.height - cropHeight, art.width, cropHeight, 0, back.canvas.height - stripHeight, back.canvas.width, stripHeight);
      back.texture.needsUpdate = true;
      lastArt = now;
    }
    renderer.render(scene, camera);
    // Recesses are static; only the selected bottle needs a render loop.
    if (revealed) frame = requestAnimationFrame(draw);
    if (completed) completed.onComplete?.(performance.now() - completed.startedAt);
  };
  draw(performance.now());

  return {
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
        duration: style === 'axis-steps' ? 600 : angularError / BACK_REVEAL_ANGULAR_SPEED * 1000,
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
    setMotion(value) {
      if (value === currentMotion) return;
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
      start = performance.now();
    },
    dispose() {
      backReveal = null;
      dragBounds = null;
      cancelAnimationFrame(frame);
      geometries.forEach(item => item.dispose());
      materials.forEach(item => item.dispose());
      labels.forEach(({ texture }) => texture.dispose());
      environmentMap.dispose();
      ribs.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
