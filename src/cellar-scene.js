import * as THREE from 'three';
import { createBottleLighting } from './bottle-scene';
import { BOTTLE_DIMENSIONS, createBottleModel } from './bottle-model';
import { DEFAULT_BOTTLE_SETTINGS, getMotionTiming } from './bottle-settings';
import { createBottleInspector } from './bottle-inspector';
import { createBottleAxes } from './bottle-axes';
import { motionPhase } from './motion-curve';

const HEX_RADIUS = 94;
const BORE_RADIUS = 65;
const MODULE_SCALE = 0.975;
const MODULE_DEPTH = 320;
const BEVEL = 1.5;
const FRONT_Z = (MODULE_DEPTH / 2) * MODULE_SCALE + BEVEL;
const BORE_EFFECTIVE = BORE_RADIUS * MODULE_SCALE;
const CLAY_PRISM_DEPTH = (MODULE_DEPTH + 2 * BEVEL) * MODULE_SCALE;
const CLAY_CAP_RADIUS = (HEX_RADIUS + BEVEL / Math.cos(Math.PI / 6)) * MODULE_SCALE;
const CLAY_CAP_APOTHEM = CLAY_CAP_RADIUS * Math.cos(Math.PI / 6);
const CLAY_BACK_Z = -240;
const CLAY_BACK_GAP = -CLAY_BACK_Z - CLAY_PRISM_DEPTH / 2;
const CLAY_BORE_DISC_RADIUS = 65;
const BASE_PROUD = 10;
const WOOD_CELL_WIDTH = 140;
const WOOD_CELL_HEIGHT = 150;
const WOOD_PLANK = 12;
const WOOD_DEPTH = 400;
const WOOD_HALF_DEPTH = WOOD_DEPTH / 2;
const WOOD_COLUMNS = 2;
const SUPPORT_Y = -(BORE_EFFECTIVE - BOTTLE_DIMENSIONS.radius);
const PULL_DISTANCE = BOTTLE_DIMENSIONS.height + 80;
const COLUMN_PITCH = HEX_RADIUS * 1.5;
const ROW_PITCH = Math.sqrt(3) * HEX_RADIUS;
const RACK_YAW = 0.16;
const RACK_PITCH = -0.08;
const CLAY_BORE_DISC_OFFSET_X = CLAY_BACK_GAP * Math.tan(RACK_YAW);
const CLAY_BORE_DISC_OFFSET_Y = -CLAY_BACK_GAP * Math.tan(RACK_PITCH) / Math.cos(RACK_YAW);
const RACK_Z = -360;
const VIEWER_Z = 0;
const IDENTITY = new THREE.Quaternion();
const SHADOW_EXTENT = 1800;

// Flights own their timing: deep-copy derived bounds and curves so live edits apply to the next run.
function snapshotFlight(motion) {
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

function moduleCenter(index) {
  const column = index % 2;
  const row = Math.floor(index / 2);
  return {
    x: column * COLUMN_PITCH,
    y: -row * ROW_PITCH + column * (ROW_PITCH / 2),
  };
}

function addHexPath(path, center, radius) {
  for (let index = 0; index < 6; index++) {
    const angle = (index / 6) * Math.PI * 2;
    const x = center.x + Math.cos(angle) * radius;
    const y = center.y + Math.sin(angle) * radius;
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function extrudeOptions() {
  return {
    depth: MODULE_DEPTH,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 2,
    curveSegments: 48,
    steps: 1,
  };
}

function createModuleGeometry() {
  const shape = new THREE.Shape();
  addHexPath(shape, { x: 0, y: 0 }, HEX_RADIUS);
  const bore = new THREE.Path();
  bore.absarc(0, 0, BORE_RADIUS, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const geometry = new THREE.ExtrudeGeometry(shape, extrudeOptions());
  geometry.translate(0, 0, -MODULE_DEPTH / 2);
  return geometry;
}

// A solid half-hex cap whose outer contour matches a full module's maximum
// scaled/beveled silhouette. The horizontal cut is the cap's outer top/bottom edge.
function createClayCapGeometry(upper) {
  const direction = upper ? 1 : -1;
  const shape = new THREE.Shape();
  shape.moveTo(-CLAY_CAP_RADIUS, 0);
  shape.lineTo(-CLAY_CAP_RADIUS / 2, direction * CLAY_CAP_APOTHEM);
  shape.lineTo(CLAY_CAP_RADIUS / 2, direction * CLAY_CAP_APOTHEM);
  shape.lineTo(CLAY_CAP_RADIUS, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: CLAY_PRISM_DEPTH,
    bevelEnabled: false,
    curveSegments: 48,
    steps: 1,
  });
  geometry.translate(0, 0, -CLAY_PRISM_DEPTH / 2);
  return geometry;
}

function createGrainTexture(repeat) {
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
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 4;
  return texture;
}

// Long wavy fibers along the board's U axis, generated once at construction.
function createWoodGrainTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  let seed = 0x9e3779b9;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  context.fillStyle = '#818181';
  context.fillRect(0, 0, size, size);
  for (let fiber = 0; fiber < 58; fiber++) {
    const base = random() * size;
    const amplitude = 1.5 + random() * 7;
    const frequency = 0.025 + random() * 0.09;
    const phase = random() * Math.PI * 2;
    const tone = Math.round(54 + random() * 142);
    context.strokeStyle = `rgba(${tone},${tone},${tone},${(0.18 + random() * 0.56).toFixed(3)})`;
    context.lineWidth = 0.4 + random() * 1.9;
    context.beginPath();
    for (let x = 0; x <= size; x += 2) {
      const y = base + Math.sin(x * frequency + phase) * amplitude + (random() - 0.5) * 0.7;
      if (x === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
  }
  for (let pore = 0; pore < size * 8; pore++) {
    const tone = Math.round(60 + random() * 150);
    context.fillStyle = `rgba(${tone},${tone},${tone},${(0.06 + random() * 0.18).toFixed(3)})`;
    context.fillRect(random() * size, random() * size, 0.6 + random() * 2.4, 0.5 + random() * 0.9);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.45, 0.85);
  texture.anisotropy = 4;
  return texture;
}

function clayStyle(count, shelfViewName) {
  const centers = Array.from({ length: count }, (_, index) => moduleCenter(index));
  const rows = Math.max(1, Math.ceil(count / 2));
  const topCapY = ROW_PITCH / 2 + CLAY_CAP_APOTHEM;
  const bottomCapY = -(rows - 1) * ROW_PITCH - CLAY_CAP_APOTHEM;
  const discOffsetX = shelfViewName === 'head-on' ? 0 : CLAY_BORE_DISC_OFFSET_X;
  const discOffsetY = shelfViewName === 'head-on' ? 0 : CLAY_BORE_DISC_OFFSET_Y;
  return {
    centers,
    supportY: SUPPORT_Y,
    frontZ: FRONT_Z,
    baseProud: BASE_PROUD,
    hitPoints(center) {
      const points = [];
      for (let index = 0; index < 16; index++) {
        const angle = (index / 16) * Math.PI * 2;
        points.push({
          x: center.x + Math.cos(angle) * BORE_EFFECTIVE,
          y: center.y + Math.sin(angle) * BORE_EFFECTIVE,
          z: FRONT_Z,
        });
      }
      return points;
    },
    build(group, resources) {
      const grain = createGrainTexture(0.025);
      resources.textures.add(grain);
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#b4694a').multiplyScalar(0.51),
        roughness: 0.88,
        metalness: 0.01,
        bumpMap: grain,
        bumpScale: 0.7,
      });
      resources.materials.add(material);
      const moduleGeometry = createModuleGeometry();
      resources.geometries.add(moduleGeometry);
      for (const center of centers) {
        const module = new THREE.Mesh(moduleGeometry, material);
        module.position.set(center.x, center.y, 0);
        module.scale.setScalar(MODULE_SCALE);
        group.add(module);
      }
      if (count >= 2) {
        const topGeometry = createClayCapGeometry(false);
        resources.geometries.add(topGeometry);
        const topCap = new THREE.Mesh(topGeometry, material);
        topCap.position.set(0, topCapY, 0);
        group.add(topCap);
      }
      if (count >= 4 && count % 2 === 0) {
        const bottomGeometry = createClayCapGeometry(true);
        resources.geometries.add(bottomGeometry);
        const bottomCap = new THREE.Mesh(bottomGeometry, material);
        bottomCap.position.set(COLUMN_PITCH, bottomCapY, 0);
        group.add(bottomCap);
      }
      const discGeometry = new THREE.CircleGeometry(CLAY_BORE_DISC_RADIUS, 48);
      resources.geometries.add(discGeometry);
      const discMaterial = new THREE.MeshStandardMaterial({
        color: '#352117',
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.08,
      });
      resources.materials.add(discMaterial);
      for (const center of centers) {
        const disc = new THREE.Mesh(discGeometry, discMaterial);
        disc.position.set(center.x + discOffsetX, center.y + discOffsetY, CLAY_BACK_Z);
        group.add(disc);
      }
    },
  };
}

function woodStyle(count) {
  const rows = Math.max(1, Math.ceil(count / WOOD_COLUMNS));
  const pitchX = WOOD_CELL_WIDTH + WOOD_PLANK;
  const pitchY = WOOD_CELL_HEIGHT + WOOD_PLANK;
  const width = WOOD_COLUMNS * WOOD_CELL_WIDTH + (WOOD_COLUMNS + 1) * WOOD_PLANK;
  const height = rows * WOOD_CELL_HEIGHT + (rows + 1) * WOOD_PLANK;
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const interiorDepth = WOOD_DEPTH - WOOD_PLANK;
  const interiorZ = WOOD_PLANK / 2;
  const centers = Array.from({ length: count }, (_, index) => ({
    x: (index % WOOD_COLUMNS - (WOOD_COLUMNS - 1) / 2) * pitchX,
    y: ((rows - 1) / 2 - Math.floor(index / WOOD_COLUMNS)) * pitchY,
  }));
  return {
    centers,
    // The horizontal bottle's base anchor sits one radius above the shelf, so the mesh rests on the floor.
    supportY: -(WOOD_CELL_HEIGHT / 2) + BOTTLE_DIMENSIONS.radius,
    frontZ: WOOD_HALF_DEPTH,
    baseProud: BASE_PROUD,
    hitPoints(center) {
      const halfCellWidth = WOOD_CELL_WIDTH / 2;
      const halfCellHeight = WOOD_CELL_HEIGHT / 2;
      return [
        { x: center.x - halfCellWidth, y: center.y - halfCellHeight, z: WOOD_HALF_DEPTH },
        { x: center.x + halfCellWidth, y: center.y - halfCellHeight, z: WOOD_HALF_DEPTH },
        { x: center.x + halfCellWidth, y: center.y + halfCellHeight, z: WOOD_HALF_DEPTH },
        { x: center.x - halfCellWidth, y: center.y + halfCellHeight, z: WOOD_HALF_DEPTH },
      ];
    },
    build(group, resources) {
      const grain = createWoodGrainTexture();
      resources.textures.add(grain);
      const material = new THREE.MeshStandardMaterial({
        color: '#5b3a27',
        roughness: 0.84,
        metalness: 0.02,
        bumpMap: grain,
        bumpScale: 2.2,
      });
      resources.materials.add(material);
      const add = (boardWidth, boardHeight, boardDepth, x, y, z) => {
        const geometry = new THREE.BoxGeometry(boardWidth, boardHeight, boardDepth);
        resources.geometries.add(geometry);
        const board = new THREE.Mesh(geometry, material);
        board.position.set(x, y, z);
        group.add(board);
      };
      add(width, height, WOOD_PLANK, 0, 0, -WOOD_HALF_DEPTH + WOOD_PLANK / 2);
      add(width, WOOD_PLANK, WOOD_DEPTH, 0, halfHeight - WOOD_PLANK / 2, 0);
      add(width, WOOD_PLANK, WOOD_DEPTH, 0, -halfHeight + WOOD_PLANK / 2, 0);
      for (let column = 0; column <= WOOD_COLUMNS; column++) {
        add(WOOD_PLANK, height - 2 * WOOD_PLANK, interiorDepth,
          -halfWidth + WOOD_PLANK / 2 + column * pitchX, 0, interiorZ);
      }
      for (let row = 1; row < rows; row++) {
        const y = ((rows - 1) / 2 - (row - 0.5)) * pitchY;
        for (let column = 0; column < WOOD_COLUMNS; column++) {
          add(WOOD_CELL_WIDTH, WOOD_PLANK, interiorDepth,
            (column - (WOOD_COLUMNS - 1) / 2) * pitchX, y, interiorZ);
        }
      }
    },
  };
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

export function createCellarScene(host, { wines, rack, slots, reducedMotion = false, orientation = 'base', settings = null, style = 'clay', shelfView = null, previewArtwork = null }) {
  const styleName = style === 'wood' ? 'wood' : 'clay';
  const viewName = shelfView === 'head-on' || shelfView === 'tilted'
    ? shelfView
    : styleName === 'wood' ? 'head-on' : 'tilted';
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

  const rackQuaternion = viewName === 'head-on'
    ? new THREE.Quaternion()
    : new THREE.Quaternion().setFromEuler(new THREE.Euler(RACK_PITCH, RACK_YAW, 0));
  const rackGroup = new THREE.Group();
  rackGroup.quaternion.copy(rackQuaternion);
  rackGroup.position.z = RACK_Z;
  scene.add(rackGroup);

  const styleDefinition = styleName === 'wood' ? woodStyle(wines.length) : clayStyle(wines.length, viewName);
  const rackResources = {
    geometries: new Set(),
    materials: new Set(),
    textures: new Set(),
  };
  styleDefinition.build(rackGroup, rackResources);
  applyShadows(rackGroup);
  rackGroup.updateMatrixWorld(true);

  const frame = (() => {
    const bounds = new THREE.Box3().setFromObject(rackGroup, true);
    if (bounds.isEmpty()) return { width: 1, height: 1, cx: 0, cy: 0 };
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    return { width: size.x, height: size.y, cx: center.x, cy: center.y };
  })();

  const previousRatio = rack.style.getPropertyValue('--cellar-rack-ratio');
  const previousRatioPriority = rack.style.getPropertyPriority('--cellar-rack-ratio');
  const buttonStyles = new Map();

  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  let currentOrientation = orientation === 'neck' ? 'neck' : 'base';
  let currentSettings = settings;
  const baseZ = value => styleDefinition.frontZ + styleDefinition.baseProud
    - (value === 'neck' ? BOTTLE_DIMENSIONS.height : 0);

  const moduleSlots = wines.map((wine, index) => {
    const center = styleDefinition.centers[index];
    const hitPoints = styleDefinition.hitPoints(center);
    const base = new THREE.Vector3(
      center.x,
      center.y + styleDefinition.supportY,
      baseZ(currentOrientation),
    );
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
      artwork: styleName === 'wood' ? previewArtwork?.get(wine.id) : undefined,
    });
    preview.update(performance.now());
    applyShadows(preview.object);
    wrapper.add(preview.object);
    return { wine, center, base, hitPoints, wrapper, preview, button: slots.get(wine.id) ?? null };
  });

  // Rack-only appearance fade. Cache each material once so fading never traverses or
  // allocates per frame; the selected bottle lives in activeRig and is untouched.
  const rackMaterialStates = [];
  const rackMaterialsSeen = new Set();
  const rackShadowCasters = [];
  const rackShadowCasterSeen = new Set();
  let rackFade = 1;
  let rackShadowsSuppressed = false;

  function registerRackMaterial(material) {
    if (!material || rackMaterialsSeen.has(material)) return;
    rackMaterialsSeen.add(material);
    const entry = {
      material,
      opacity: material.opacity,
      transparent: material.transparent,
      depthWrite: material.depthWrite,
    };
    rackMaterialStates.push(entry);
    if (rackFade < 1) {
      if (!material.transparent) {
        material.transparent = true;
        material.needsUpdate = true;
      }
      material.opacity = entry.opacity * rackFade;
      material.depthWrite = false;
    }
  }

  function registerRackShadowCaster(mesh) {
    if (!mesh.castShadow || rackShadowCasterSeen.has(mesh)) return;
    rackShadowCasterSeen.add(mesh);
    rackShadowCasters.push({ mesh, castShadow: true });
    if (rackShadowsSuppressed) mesh.castShadow = false;
  }

  function registerRackSubtree(root) {
    root.traverse(child => {
      if (!child.isMesh) return;
      registerRackShadowCaster(child);
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) registerRackMaterial(material);
    });
  }

  registerRackSubtree(rackGroup);

  function captureRackAppearance() {
    for (const entry of rackMaterialStates) {
      entry.opacity = entry.material.opacity;
      entry.transparent = entry.material.transparent;
      entry.depthWrite = entry.material.depthWrite;
    }
  }

  function applyRackFade(next) {
    const fade = next >= 1 ? 1 : next <= 0 ? 0 : next;
    if (fade === rackFade) return;
    rackFade = fade;
    const fading = fade < 1;
    for (const entry of rackMaterialStates) {
      const material = entry.material;
      const transparent = fading || entry.transparent;
      if (material.transparent !== transparent) {
        // Flipping transparent changes the shader/blending path, so recompile once here
        // rather than every frame; already-transparent glass keeps its state untouched.
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      if (fading) {
        material.opacity = entry.opacity * fade;
        material.depthWrite = false;
      } else {
        material.opacity = entry.opacity;
        material.depthWrite = entry.depthWrite;
      }
    }
    // Transparent meshes would still cast fully opaque shadows, leaving a ghost rack.
    if (fading !== rackShadowsSuppressed) {
      rackShadowsSuppressed = fading;
      for (const entry of rackShadowCasters) entry.mesh.castShadow = entry.castShadow && !fading;
    }
  }

  const activeRig = new THREE.Group();
  activeRig.visible = false;
  scene.add(activeRig);

  let active = null;
  let inspector = null;
  let axes = null;
  let axesVisible = false;
  let inspectListener = null;
  let path = 0;
  let flight = snapshotFlight(DEFAULT_BOTTLE_SETTINGS.motion);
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

  function updateRackFade() {
    // Forced-visible (workbench) racks stay opaque; auto racks fade with the pickup path.
    // Fully opaque through withdrawal (path <= pullEnd), gone by settleStart, symmetric on return.
    let fade = 1;
    if (rackVisibility === 'auto' && active) {
      if (viewerHidesRack) {
        fade = 0;
      } else if (transition) {
        const { pullEnd, settleStart } = flight;
        if (path >= settleStart) fade = 0;
        else if (path > pullEnd) {
          const t = (path - pullEnd) / Math.max(settleStart - pullEnd, 1e-6);
          fade = 1 - t * t * (3 - 2 * t);
        }
      }
    }
    applyRackFade(fade);
  }

  function updateVisibility() {
    const selectedId = active ? active.wine.id : null;
    for (const slot of moduleSlots) slot.wrapper.visible = slot.wine.id !== selectedId;
    rackGroup.visible = rackVisibility === 'visible' || (rackVisibility === 'auto' && !viewerHidesRack);
    activeRig.visible = Boolean(active);
    updateRackFade();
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
      for (const point of slot.hitPoints) {
        scratchPoint
          .set(point.x, point.y, point.z)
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
    if (rack.style.getPropertyValue('--cellar-rack-ratio') !== ratio) rack.style.setProperty('--cellar-rack-ratio', ratio);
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
    const liftEnd = flight.liftEnd;
    const pullEnd = flight.pullEnd;
    const settleStart = flight.settleStart;
    const curves = flight.curves;
    const lift = motionPhase(path, 0, liftEnd, curves.lift);
    const pull = motionPhase(path, liftEnd, pullEnd, curves.pull);
    const blend = motionPhase(path, pullEnd, settleStart, curves.travel);
    const settle = motionPhase(path, settleStart, 1, curves.settle);
    const extraLift = flight.lift * motionPhase(
      path,
      pullEnd,
      Math.min(pullEnd + 0.08, settleStart),
      curves.travel,
    );

    scratchBase.copy(slot.base).multiplyScalar(rackScale).applyQuaternion(rackQuaternion).add(rackGroup.position);
    scratchDirection.set(0, 1, 0).applyQuaternion(rackQuaternion);
    scratchBase.addScaledVector(scratchDirection, -styleDefinition.supportY * rackScale * lift);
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
    updateRackFade();
    applyActivePose();
    const completion = active.model.update(now);
    if (axes) axes.update(now);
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
    flight = snapshotFlight(motion);
    const duration = flight.duration;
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
    updateVisibility();
    ensureFrame();
    return true;
  }

  function disposeActive() {
    if (!active) return;
    const model = active.model;
    model.setRotationObserver(null);
    if (axes) {
      axes.endRotation();
      axes.dispose();
      axes = null;
    }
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
    const ownedAxes = createBottleAxes({ scene, model });
    axes = ownedAxes;
    ownedAxes.setVisible(axesVisible);
    model.setRotationObserver(delta => {
      ownedInspector.rotation(delta);
      ownedAxes.rotation(delta);
    });
    updateVisibility();
    ensureFrame();
  }

  function clearSelection() {
    disposeActive();
    if (transition) transition = null;
    viewerHidesRack = false;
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
      active.model.setMotion(value);
    } else if (value === 'parked') {
      path = 0;
      viewerHidesRack = false;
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
    // The stage/sidebar rect can move without resizing the rack; re-project the rack group.
    layoutDirty = true;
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
    // Preview glass can change transparency with liquid settings; keep the restore baseline current.
    if (rackFade === 1) captureRackAppearance();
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

  function setLabelArtwork(wineId, canvas) {
    if (styleName !== 'wood' || !canvas) return;
    const slot = moduleSlots.find(candidate => candidate.wine.id === wineId);
    if (!slot) return;
    slot.preview.setArtwork(canvas);
    slot.preview.update(performance.now());
    // Labels attach after construction; register only newly added materials/shadows once.
    registerRackSubtree(slot.preview.object);
    schedule();
  }

  function setRackVisible(visible) {
    rackVisibility = visible ? 'visible' : 'hidden';
    updateVisibility();
    if (active) ensureFrame();
    else schedule();
  }

  function setAxesVisible(visible) {
    axesVisible = Boolean(visible);
    if (axes) axes.setVisible(axesVisible);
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
      updateVisibility();
      if (active) ensureFrame();
    },
    setMotion,
    setSettings,
    setOrientation,
    setLabelArtwork,
    setRackVisible,
    setAxesVisible,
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
      if (axes) {
        axes.endRotation();
        ensureFrame();
      }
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
      }
      scene.remove(rackGroup);
      scene.remove(activeRig);
      for (const geometry of rackResources.geometries) geometry.dispose();
      for (const material of rackResources.materials) material.dispose();
      for (const texture of rackResources.textures) texture.dispose();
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
      if (previousRatio === '') rack.style.removeProperty('--cellar-rack-ratio');
      else rack.style.setProperty('--cellar-rack-ratio', previousRatio, previousRatioPriority);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
