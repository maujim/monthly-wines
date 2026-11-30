import * as THREE from 'three';
import { createBottleLighting } from './bottle-scene';
import { BOTTLE_DIMENSIONS, BOTTLE_TRANSITION, createBottleModel } from './bottle-model';
import { DEFAULT_BOTTLE_SETTINGS } from './bottle-settings';
import { createBottleInspector } from './bottle-inspector';

const HEX_RADIUS = 94;
const BORE_RADIUS = 65;
const MODULE_SCALE = 0.975;
const MODULE_DEPTH = 320;
const BEVEL = 1.5;
const HALF_DEPTH = (MODULE_DEPTH / 2) * MODULE_SCALE + BEVEL;
const FRONT_Z = (MODULE_DEPTH / 2) * MODULE_SCALE + BEVEL;
const BORE_EFFECTIVE = BORE_RADIUS * MODULE_SCALE;
const BASE_PROUD = 10;
const SUPPORT_Y = -(BORE_EFFECTIVE - BOTTLE_DIMENSIONS.radius);
const LIFT_END = 0.08;
const PULL_DISTANCE = BOTTLE_DIMENSIONS.height + 80;
const COLUMN_PITCH = HEX_RADIUS * 1.5;
const ROW_PITCH = Math.sqrt(3) * HEX_RADIUS;
const RACK_YAW = 0.16;
const RACK_PITCH = -0.08;
const RACK_Z = -360;
const VIEWER_Z = 0;
const IDENTITY = new THREE.Quaternion();
const SHADOW_EXTENT = 1800;

const smoothstep = (value, min, max) => {
  const t = THREE.MathUtils.clamp((value - min) / (max - min || 1), 0, 1);
  return t * t * (3 - 2 * t);
};

function moduleCenter(index) {
  const column = index % 2;
  const row = Math.floor(index / 2);
  return {
    x: column * COLUMN_PITCH,
    y: -row * ROW_PITCH + column * (ROW_PITCH / 2),
  };
}

function createModuleGeometry() {
  const shape = new THREE.Shape();
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * Math.PI * 2;
    const x = Math.cos(angle) * HEX_RADIUS;
    const y = Math.sin(angle) * HEX_RADIUS;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, BORE_RADIUS, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: MODULE_DEPTH,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 2,
    curveSegments: 48,
    steps: 1,
  });
  geometry.translate(0, 0, -MODULE_DEPTH / 2);
  return geometry;
}

function createGrainTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  let seed = 0x6d2b79f5;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = 0; index < size * size; index++) {
    const tone = Math.round(126 + (random() - 0.5) * 92);
    image.data[index * 4] = tone;
    image.data[index * 4 + 1] = tone;
    image.data[index * 4 + 2] = tone;
    image.data[index * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.025, 0.025);
  texture.anisotropy = 4;
  return texture;
}

function insideBottleLiquid(object) {
  let node = object;
  while (node) {
    if (node.name === 'bottle-liquid') return true;
    node = node.parent;
  }
  return false;
}

function applyShadows(root) {
  root.traverse(child => {
    if (!child.isMesh || insideBottleLiquid(child)) return;
    child.castShadow = true;
    child.receiveShadow = true;
  });
}

export function createCellarScene(host, { wines, rack, slots, reducedMotion = false, orientation = 'base', settings = null }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.style.position = 'fixed';
  canvas.style.left = '0';
  canvas.style.top = '0';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  camera.position.set(0, 0, 1200);
  const lighting = createBottleLighting(renderer, scene);
  const key = lighting.key;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -SHADOW_EXTENT;
  key.shadow.camera.right = SHADOW_EXTENT;
  key.shadow.camera.top = SHADOW_EXTENT;
  key.shadow.camera.bottom = -SHADOW_EXTENT;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 3000;
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 1.5;

  const rackQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(RACK_PITCH, RACK_YAW, 0));
  const rackGroup = new THREE.Group();
  rackGroup.quaternion.copy(rackQuaternion);
  rackGroup.position.z = RACK_Z;
  scene.add(rackGroup);

  const frame = (() => {
    const effectiveRadius = HEX_RADIUS * MODULE_SCALE + BEVEL;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const point = new THREE.Vector3();
    for (let index = 0; index < wines.length; index++) {
      const center = moduleCenter(index);
      for (let corner = 0; corner < 6; corner++) {
        const angle = (corner / 6) * Math.PI * 2;
        const x = center.x + Math.cos(angle) * effectiveRadius;
        const y = center.y + Math.sin(angle) * effectiveRadius;
        for (const z of [-HALF_DEPTH, HALF_DEPTH]) {
          point.set(x, y, z).applyQuaternion(rackQuaternion);
          minX = Math.min(minX, point.x);
          maxX = Math.max(maxX, point.x);
          minY = Math.min(minY, point.y);
          maxY = Math.max(maxY, point.y);
        }
      }
    }
    return {
      width: maxX - minX,
      height: maxY - minY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  })();

  const previousRatio = rack.style.getPropertyValue('--clay-rack-ratio');
  const previousRatioPriority = rack.style.getPropertyPriority('--clay-rack-ratio');
  const buttonStyles = new Map();

  const grain = createGrainTexture();
  const moduleGeometry = createModuleGeometry();
  const clayColor = new THREE.Color('#b4694a');
  const clayMaterial = new THREE.MeshStandardMaterial({
    color: clayColor,
    roughness: 0.88,
    metalness: 0.01,
    bumpMap: grain,
    bumpScale: 0.7,
  });
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const dimmedMaterials = new Map();
  let rackDimmed = false;

  let currentOrientation = orientation === 'neck' ? 'neck' : 'base';
  let currentSettings = settings;
  const baseZ = value => FRONT_Z + BASE_PROUD - (value === 'neck' ? BOTTLE_DIMENSIONS.height : 0);

  const moduleSlots = wines.map((wine, index) => {
    const center = moduleCenter(index);
    const module = new THREE.Mesh(moduleGeometry, clayMaterial);
    module.position.set(center.x, center.y, 0);
    module.scale.setScalar(MODULE_SCALE);
    module.castShadow = true;
    module.receiveShadow = true;
    rackGroup.add(module);
    const base = new THREE.Vector3(center.x, center.y + SUPPORT_Y, baseZ(currentOrientation));
    const wrapper = new THREE.Group();
    wrapper.position.copy(base);
    rackGroup.add(wrapper);
    const preview = createBottleModel({
      wine,
      revealed: false,
      reducedMotion,
      motion: 'parked',
      orientation: currentOrientation,
      settings: currentSettings,
      anisotropy,
    });
    preview.update(performance.now());
    applyShadows(preview.object);
    wrapper.add(preview.object);
    return { wine, center, base, wrapper, preview, module, button: slots.get(wine.id) ?? null };
  });

  for (const slot of moduleSlots) {
    slot.preview.object.traverse(child => {
      if (!child.isMesh || !child.material) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (!material.color || dimmedMaterials.has(material)) continue;
        dimmedMaterials.set(material, {
          color: material.color.clone(),
          envMapIntensity: Number.isFinite(material.envMapIntensity) ? material.envMapIntensity : null,
        });
      }
    });
  }

  function applyRackDim() {
    const factor = rackDimmed ? 0.51 : 1;
    clayMaterial.color.copy(clayColor).multiplyScalar(factor);
    for (const [material, state] of dimmedMaterials) {
      material.color.copy(state.color).multiplyScalar(factor);
      if (state.envMapIntensity !== null) material.envMapIntensity = state.envMapIntensity * factor;
    }
  }

  const activeRig = new THREE.Group();
  activeRig.visible = false;
  scene.add(activeRig);

  let active = null;
  let inspector = null;
  let inspectListener = null;
  let path = 0;
  let flight = {
    pullEnd: BOTTLE_TRANSITION.pullEnd,
    settleStart: BOTTLE_TRANSITION.settleStart,
    lift: DEFAULT_BOTTLE_SETTINGS.motion.lift,
  };
  let transition = null;
  let viewTarget = null;
  let rackVisibility = 'auto';
  let viewerHidesRack = false;
  let disposed = false;
  let width = 0;
  let height = 0;
  let rackScale = 1;
  let layoutDirty = true;
  let frameHandle = 0;
  let idleHandle = 0;

  const scratchBase = new THREE.Vector3();
  const scratchDirection = new THREE.Vector3();
  const scratchPoint = new THREE.Vector3();
  const scratchRack = new THREE.Vector3();
  const scratchViewer = new THREE.Vector3();

  function resizeViewport() {
    const nextWidth = window.innerWidth;
    const nextHeight = window.innerHeight;
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    renderer.setSize(width, height);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
  }

  function updateVisibility() {
    const selectedId = active ? active.wine.id : null;
    for (const slot of moduleSlots) slot.wrapper.visible = slot.wine.id !== selectedId;
    rackGroup.visible = rackVisibility === 'visible' || (rackVisibility === 'auto' && !viewerHidesRack);
    activeRig.visible = Boolean(active);
  }

  function buttonMapping(button) {
    if (!buttonStyles.has(button)) {
      buttonStyles.set(button, {
        left: button.style.left,
        top: button.style.top,
        width: button.style.width,
        height: button.style.height,
        position: button.style.position,
        transform: button.style.transform,
      });
    }
    return buttonStyles.get(button);
  }

  function updateSlotButtons(rect) {
    const originX = rect.left + rack.clientLeft;
    const originY = rect.top + rack.clientTop;
    for (const slot of moduleSlots) {
      const button = slots.get(slot.wine.id);
      if (!button) continue;
      slot.button = button;
      buttonMapping(button);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let sample = 0; sample < 16; sample++) {
        const angle = (sample / 16) * Math.PI * 2;
        scratchPoint
          .set(
            slot.center.x + Math.cos(angle) * BORE_EFFECTIVE,
            slot.center.y + Math.sin(angle) * BORE_EFFECTIVE,
            FRONT_Z,
          )
          .multiplyScalar(rackScale)
          .applyQuaternion(rackQuaternion)
          .add(rackGroup.position);
        const screenX = width / 2 + scratchPoint.x;
        const screenY = height / 2 - scratchPoint.y;
        minX = Math.min(minX, screenX);
        maxX = Math.max(maxX, screenX);
        minY = Math.min(minY, screenY);
        maxY = Math.max(maxY, screenY);
      }
      button.style.position = 'absolute';
      button.style.left = `${(minX - originX).toFixed(2)}px`;
      button.style.top = `${(minY - originY).toFixed(2)}px`;
      button.style.width = `${(maxX - minX).toFixed(2)}px`;
      button.style.height = `${(maxY - minY).toFixed(2)}px`;
      button.style.transform = 'none';
    }
  }

  function prepareLayout() {
    layoutDirty = false;
    resizeViewport();
    const ratio = (frame.width / frame.height).toFixed(4);
    if (rack.style.getPropertyValue('--clay-rack-ratio') !== ratio) rack.style.setProperty('--clay-rack-ratio', ratio);
    const rect = rack.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const fit = Math.min(rect.width / frame.width, rect.height / frame.height);
      rackScale = Number.isFinite(fit) && fit > 0 ? fit : 1;
      rackGroup.position.set(
        rect.left + rect.width / 2 - width / 2 - rackScale * frame.cx,
        height / 2 - (rect.top + rect.height / 2) - rackScale * frame.cy,
        RACK_Z,
      );
    }
    rackGroup.scale.setScalar(rackScale);
    updateSlotButtons(rect);
  }

  function updateTransition(now) {
    if (!transition || transition.done) return;
    const raw = transition.duration > 0 ? (now - transition.startedAt) / transition.duration : 1;
    const progress = THREE.MathUtils.clamp(raw, 0, 1);
    path = transition.phase === 'opening' ? progress : 1 - progress;
    if (progress >= 1) transition.finished = true;
  }

  function applyActivePose() {
    if (!active) return;
    const slot = active.slot;
    const pullEnd = flight.pullEnd;
    const settleStart = flight.settleStart;
    const lift = smoothstep(path, 0, LIFT_END);
    const pull = smoothstep(path, LIFT_END, pullEnd);
    const blend = smoothstep(path, pullEnd, settleStart);
    const settle = smoothstep(path, settleStart, 1);
    const extraLift = flight.lift * smoothstep(path, pullEnd, Math.min(pullEnd + 0.08, settleStart));

    scratchBase.copy(slot.base).multiplyScalar(rackScale).applyQuaternion(rackQuaternion).add(rackGroup.position);
    scratchDirection.set(0, 1, 0).applyQuaternion(rackQuaternion);
    scratchBase.addScaledVector(scratchDirection, -SUPPORT_Y * rackScale * lift);
    scratchDirection.set(0, 0, 1).applyQuaternion(rackQuaternion);
    scratchRack.copy(scratchBase).addScaledVector(scratchDirection, PULL_DISTANCE * rackScale * pull);
    scratchRack.y += extraLift * rackScale;

    const targetScale = viewTarget && viewTarget.scale > 0 ? viewTarget.scale : 1;
    const targetX = viewTarget ? viewTarget.x : width / 2;
    const targetY = viewTarget ? viewTarget.y : height / 2;
    scratchViewer.set(
      targetX - width / 2,
      height / 2 - targetY + 5 * (1 - settle) * blend,
      VIEWER_Z,
    );

    activeRig.position.lerpVectors(scratchRack, scratchViewer, blend);
    activeRig.quaternion.copy(rackQuaternion).slerp(IDENTITY, blend);
    const scale = path <= pullEnd
      ? rackScale
      : THREE.MathUtils.lerp(rackScale, targetScale * (1 + 0.015 * (1 - settle)), blend);
    activeRig.scale.setScalar(scale);
  }

  function completeTransition(now) {
    if (!transition || transition.done || !transition.finished) return;
    const callback = transition.onComplete;
    const elapsed = Math.max(0, now - transition.startedAt);
    path = transition.phase === 'opening' ? 1 : 0;
    transition.done = true;
    transition = null;
    if (callback) callback(elapsed);
  }

  function ensureFrame() {
    if (frameHandle || disposed) return;
    frameHandle = requestAnimationFrame(tick);
  }

  function tick(now) {
    frameHandle = 0;
    if (disposed) return;
    if (layoutDirty) prepareLayout();
    if (!active) {
      renderer.render(scene, camera);
      return;
    }
    updateTransition(now);
    applyActivePose();
    const completion = active.model.update(now);
    renderer.render(scene, camera);
    if (completion) completion();
    completeTransition(now);
    if (!disposed && active) ensureFrame();
  }

  function renderIdle() {
    if (disposed) return;
    if (layoutDirty) prepareLayout();
    renderer.render(scene, camera);
  }

  function schedule() {
    layoutDirty = true;
    if (active) {
      ensureFrame();
      return;
    }
    if (idleHandle) return;
    idleHandle = requestAnimationFrame(() => {
      idleHandle = 0;
      if (disposed) return;
      if (active) ensureFrame();
      else renderIdle();
    });
  }

  function startTransition(phase, onComplete) {
    if (!active || (phase !== 'opening' && phase !== 'closing')) return false;
    const startedAt = performance.now();
    const motion = currentSettings ? currentSettings.motion : DEFAULT_BOTTLE_SETTINGS.motion;
    flight = {
      pullEnd: motion.pullEnd,
      settleStart: motion.settleStart,
      lift: motion.lift,
    };
    const duration = motion.duration;
    path = phase === 'opening' ? 0 : 1;
    active.model.setMotion(phase, startedAt);
    transition = {
      phase,
      startedAt,
      duration,
      onComplete: typeof onComplete === 'function' ? onComplete : null,
      done: false,
      finished: false,
    };
    viewerHidesRack = false;
    rackDimmed = true;
    applyRackDim();
    updateVisibility();
    ensureFrame();
    return true;
  }

  function disposeActive() {
    if (!active) return;
    const model = active.model;
    model.setRotationObserver(null);
    if (inspector) {
      inspector.dispose();
      inspector = null;
    }
    model.dispose();
    activeRig.remove(model.object);
    activeRig.visible = false;
    active = null;
  }

  function selectWine(wine, artwork) {
    if (active && active.wine.id === wine.id) return;
    disposeActive();
    if (transition) transition = null;
    viewerHidesRack = false;
    rackDimmed = false;
    applyRackDim();
    const slot = moduleSlots.find(candidate => candidate.wine.id === wine.id);
    if (!slot) return;
    const model = createBottleModel({
      wine,
      revealed: true,
      reducedMotion,
      motion: 'parked',
      artwork,
      anisotropy,
      externalTravel: true,
      orientation: currentOrientation,
      settings: currentSettings,
    });
    applyShadows(model.object);
    activeRig.add(model.object);
    activeRig.visible = true;
    path = 0;
    active = { wine, slot, model };
    const ownedInspector = createBottleInspector({
      camera,
      root: model.object,
      container: model.geometryRoot,
      onInspect: payload => {
        if (inspectListener) inspectListener(payload);
      },
    });
    inspector = ownedInspector;
    model.setRotationObserver(delta => ownedInspector.rotation(delta));
    updateVisibility();
    ensureFrame();
  }

  function clearSelection() {
    disposeActive();
    if (transition) transition = null;
    viewerHidesRack = false;
    rackDimmed = false;
    applyRackDim();
    updateVisibility();
    schedule();
  }

  function setMotion(value) {
    if (!active) return;
    if (value === 'opening' || value === 'closing') {
      if (!transition) {
        startTransition(value, null);
        return;
      }
      viewerHidesRack = false;
      active.model.setMotion(value);
    } else if (value === 'open' || value === 'info') {
      path = 1;
      viewerHidesRack = true;
      rackDimmed = false;
      applyRackDim();
      active.model.setMotion(value);
    } else if (value === 'parked') {
      path = 0;
      viewerHidesRack = false;
      rackDimmed = false;
      applyRackDim();
      active.model.setMotion(value);
    }
    updateVisibility();
    ensureFrame();
  }

  function setViewTarget(next) {
    if (!next) return;
    const scale = Number(next.scale);
    viewTarget = {
      x: Number(next.x),
      y: Number(next.y),
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
    };
    if (active) ensureFrame();
    else schedule();
  }

  function origin(wineId) {
    if (layoutDirty) prepareLayout();
    const slot = moduleSlots.find(candidate => candidate.wine.id === wineId);
    if (!slot) return null;
    scratchPoint.copy(slot.base).multiplyScalar(rackScale).applyQuaternion(rackQuaternion).add(rackGroup.position);
    return { x: width / 2 + scratchPoint.x, y: height / 2 - scratchPoint.y, scale: rackScale };
  }

  function setSettings(next) {
    currentSettings = next;
    const now = performance.now();
    for (const slot of moduleSlots) {
      slot.preview.setSettings(next);
      slot.preview.update(now);
    }
    if (active) active.model.setSettings(next);
    if (active) ensureFrame();
    else schedule();
  }

  function setOrientation(value) {
    const next = value === 'neck' ? 'neck' : 'base';
    if (next === currentOrientation) return;
    currentOrientation = next;
    const z = baseZ(next);
    const now = performance.now();
    for (const slot of moduleSlots) {
      slot.base.z = z;
      slot.wrapper.position.z = z;
      slot.preview.setOrientation(next);
      slot.preview.update(now);
    }
    if (active) active.model.setOrientation(next);
    layoutDirty = true;
    if (active) ensureFrame();
    else schedule();
  }

  function setRackVisible(visible) {
    rackVisibility = visible ? 'visible' : 'hidden';
    updateVisibility();
    if (active) ensureFrame();
    else schedule();
  }

  const resizeObserver = new ResizeObserver(schedule);
  resizeObserver.observe(rack);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, { passive: true });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule);

  resizeViewport();
  prepareLayout();
  updateVisibility();
  renderer.render(scene, camera);

  return {
    selectWine,
    clearSelection,
    mount(nextHost) {
      const target = nextHost || host;
      if (target && canvas.parentNode !== target) target.appendChild(canvas);
      if (target && canvas.style.width !== `${width}px`) {
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
      schedule();
    },
    origin,
    setViewTarget,
    transition(phase, onComplete) {
      return startTransition(phase, onComplete);
    },
    cancelTransition() {
      transition = null;
      rackDimmed = false;
      applyRackDim();
      updateVisibility();
      if (active) ensureFrame();
    },
    setMotion,
    setSettings,
    setOrientation,
    setRackVisible,
    setInspectListener(listener) {
      inspectListener = typeof listener === 'function' ? listener : null;
    },
    inspect(clientX, clientY, bounds) {
      return inspector ? inspector.inspect(clientX, clientY, bounds) : null;
    },
    beginRotation(x, y, bounds) {
      if (!active) return;
      active.model.beginRotation(x, y, bounds);
      ensureFrame();
    },
    rotateTo(x, y) {
      if (!active) return;
      active.model.rotateTo(x, y);
      ensureFrame();
    },
    endRotation() {
      if (!active) return;
      active.model.endRotation();
    },
    rotateBy(x, y) {
      if (!active) return;
      active.model.rotateBy(x, y);
      ensureFrame();
    },
    showBack(style, onComplete) {
      if (!active) return 'blocked';
      const result = active.model.showBack(style, onComplete);
      if (result === 'started') ensureFrame();
      return result;
    },
    resetRotation() {
      if (!active) return;
      active.model.resetRotation();
      ensureFrame();
    },
    dispose() {
      disposed = true;
      if (frameHandle) cancelAnimationFrame(frameHandle);
      if (idleHandle) cancelAnimationFrame(idleHandle);
      frameHandle = 0;
      idleHandle = 0;
      resizeObserver.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', schedule);
      transition = null;
      disposeActive();
      for (const slot of moduleSlots) {
        slot.wrapper.remove(slot.preview.object);
        slot.preview.dispose();
        rackGroup.remove(slot.module);
      }
      scene.remove(rackGroup);
      scene.remove(activeRig);
      moduleGeometry.dispose();
      clayMaterial.dispose();
      grain.dispose();
      lighting.dispose();
      for (const [button, styles] of buttonStyles) {
        button.style.left = styles.left;
        button.style.top = styles.top;
        button.style.width = styles.width;
        button.style.height = styles.height;
        button.style.position = styles.position;
        button.style.transform = styles.transform;
      }
      buttonStyles.clear();
      if (previousRatio === '') rack.style.removeProperty('--clay-rack-ratio');
      else rack.style.setProperty('--clay-rack-ratio', previousRatio, previousRatioPriority);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
