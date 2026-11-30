import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WIDTH = 440;
const HEIGHT = 520;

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
  const star = () => {
    context.fillStyle = '#8f754b';
    context.font = '48px Georgia';
    context.fillText('✳', 200, y + 31);
    y += 64;
    context.fillStyle = '#302c26';
  };
  star();
  context.font = 'italic 24px Georgia';
  y = wrapText(context, wine.tastingNote, 200, y, 328, 32);
  star();
  context.font = '26px sans-serif';
  for (const [name, value] of [['Style', wine.style], ['Region', wine.region], ['Vintage', wine.vintage]]) {
    if (!value) continue;
    context.textAlign = 'left';
    context.fillStyle = '#8f754b';
    context.fillText(name, 30, y);
    context.textAlign = 'right';
    context.fillStyle = '#302c26';
    // Keep long regions and styles inside the label without truncating them.
    context.fillText(value, 370, y, 255);
    y += 39;
  }
}

export function createBottleScene(host, { wine, revealed, reducedMotion, motion }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(WIDTH, HEIGHT);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-220, 220, 430, -90, 1, 2000);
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
  const textures = [];
  function mesh(geometry, material, parent = model) {
    geometries.push(geometry);
    materials.push(material);
    const object = new THREE.Mesh(geometry, material);
    parent.add(object);
    return object;
  }

  // The profile is revolved into one continuous, smoothly shaded surface.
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

  let front;
  let frontTexture;
  let back;
  let backTexture;
  if (revealed) {
    front = labelCanvas();
    back = labelCanvas();
    paintFront(front, wine);
    paintBack(back, wine);
    for (const [canvas, angle] of [[front, -0.9], [back, Math.PI - 0.9]]) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      textures.push(texture);
      if (canvas === front) frontTexture = texture;
      else backTexture = texture;
      const label = mesh(new THREE.CylinderGeometry(55.35, 55.35, 168, 96, 1, true, angle, 1.8), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.FrontSide }));
      label.position.y = 124;
    }
  }

  let frame;
  let disposed = false;
  let currentMotion = motion;
  let start = performance.now();
  let lastArt = -Infinity;
  let captured = false;
  const previousPointer = new THREE.Vector3();
  const nextPointer = new THREE.Vector3();
  const deltaRotation = new THREE.Quaternion();
  const localDelta = new THREE.Quaternion();
  const leanInverse = new THREE.Quaternion();
  const vertical = new THREE.Vector3();
  const stage = host.closest('.bottle-stage');
  let dragBounds = null;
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
    if (disposed) return;
    const progress = reducedMotion ? 1 : Math.min(1, (now - start) / 1300);
    let tilt = 0;
    if (currentMotion === 'parked') tilt = 1;
    else if (currentMotion === 'opening') {
      const t = THREE.MathUtils.clamp((progress - 0.35) / 0.65, 0, 1);
      tilt = 1 - t * t * (3 - 2 * t);
    } else if (currentMotion === 'closing') {
      const t = THREE.MathUtils.clamp(progress / 0.7, 0, 1);
      tilt = t * t * (3 - 2 * t);
    }
    bottle.rotation.x = -tilt * Math.PI / 2;
    // A fixed center-pivoted lean, not an automatic spin; straighten for the recess.
    lean.rotation.z = THREE.MathUtils.degToRad(10) * (1 - tilt);
    lean.position.y = 190 + 8 * (1 - tilt);
    if (stage && currentMotion === 'open') {
      // Keep a sideways or upside-down bottle inside the same viewport.
      vertical.set(0, 1, 0).applyQuaternion(turntable.quaternion).applyQuaternion(lean.quaternion);
      const width = 110 * Math.sqrt(Math.max(0, 1 - vertical.x ** 2)) + 380 * Math.abs(vertical.x);
      const height = 110 * Math.sqrt(Math.max(0, 1 - vertical.y ** 2)) + 380 * Math.abs(vertical.y);
      const scale = Number(host.closest('.bottle-carrier').style.getPropertyValue('--view-scale')) || 1;
      turntable.scale.setScalar(Math.min(1, (stage.clientWidth - 20) / scale / width, (stage.clientHeight - 24) / scale / height));
    } else turntable.scale.setScalar(1);
    const art = host.parentElement.querySelector('.shader-source canvas');
    if (front && art && art.width && (!reducedMotion || !captured) && now - lastArt >= 100) {
      paintFront(front, wine, art);
      frontTexture.needsUpdate = true;
      // Repeat a crop of the same live artwork across the bottom tenth of the back.
      const stripHeight = Math.round(back.height * 0.1);
      const cropHeight = art.width * stripHeight / back.width;
      back.getContext('2d').drawImage(art, 0, art.height - cropHeight, art.width, cropHeight, 0, back.height - stripHeight, back.width, stripHeight);
      backTexture.needsUpdate = true;
      captured = true;
      lastArt = now;
    }
    renderer.render(scene, camera);
    // Recesses are static; only the selected bottle needs a render loop.
    if (revealed) frame = requestAnimationFrame(draw);
  };
  draw(performance.now());

  return {
    beginRotation(x, y, bounds) {
      dragBounds = bounds;
      spherePoint(x, y, bounds, previousPointer);
    },
    rotateTo(x, y) {
      if (!dragBounds) return;
      spherePoint(x, y, dragBounds, nextPointer);
      deltaRotation.setFromUnitVectors(previousPointer, nextPointer);
      applyRotation(deltaRotation);
      previousPointer.copy(nextPointer);
    },
    endRotation() { dragBounds = null; },
    rotateBy(x, y) {
      const distance = Math.hypot(x, y);
      if (!distance) return;
      nextPointer.set(y, x, 0).normalize();
      deltaRotation.setFromAxisAngle(nextPointer, distance * 0.01);
      applyRotation(deltaRotation);
    },
    resetRotation() { dragBounds = null; turntable.quaternion.identity(); },
    setMotion(value) { if (value !== currentMotion) { currentMotion = value; start = performance.now(); } },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      geometries.forEach(item => item.dispose());
      materials.forEach(item => item.dispose());
      textures.forEach(item => item.dispose());
      environmentMap.dispose();
      ribs.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
