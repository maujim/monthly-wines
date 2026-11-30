import * as THREE from 'three';

const PIVOT_LOCAL = new THREE.Vector3(0, 190, 0);
const AXIS_LENGTH = 64;
const AXIS_HEAD_LENGTH = 12;
const AXIS_HEAD_RADIUS = 4.2;
const AXIS_SHAFT_RADIUS = 1.2;
const RING_RADIUS = 44;
const RING_SEGMENTS = 48;
const LABEL_GAP = 14;
const LABEL_SIZE = 24;
const NEUTRAL_OPACITY = 0.58;
const ACTIVE_OPACITY = 1;
const FADED_OPACITY = 0.14;
const RING_OPACITY_RATIO = 0.2;
const OPACITY_SETTLE_SECONDS = 0.055;
const AXIS_EPSILON = 1e-6;
const OVERLAY_RENDER_ORDER = 100;
const ARROW_RENDER_ORDER = 110;

const AXIS_DEFINITIONS = [
  { label: 'X', color: '#e2554d', quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2) },
  { label: 'Y', color: '#59c06a', quaternion: new THREE.Quaternion() },
  { label: 'Z', color: '#4f8cff', quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2) },
];

function createLabelTexture(label, color) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, size, size);
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  context.fillStyle = 'rgba(10, 14, 11, 0.84)';
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = color;
  context.stroke();
  context.font = 'bold 34px ui-monospace, SFMono-Regular, Menlo, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(label, size / 2, size / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function configureOverlay(object, renderOrder) {
  object.castShadow = false;
  object.receiveShadow = false;
  object.raycast = () => {};
  object.renderOrder = renderOrder;
}

export function createBottleAxes({ scene, model }) {
  if (!scene || !model || !model.geometryRoot) {
    throw new Error('createBottleAxes requires a scene and the model wrapper with geometryRoot');
  }

  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const axesRoot = new THREE.Group();
  axesRoot.name = 'BottleAxes';
  axesRoot.visible = false;
  scene.add(axesRoot);

  const shaftGeometry = new THREE.CylinderGeometry(
    AXIS_SHAFT_RADIUS,
    AXIS_SHAFT_RADIUS,
    AXIS_LENGTH - AXIS_HEAD_LENGTH,
    8,
  );
  const headGeometry = new THREE.ConeGeometry(AXIS_HEAD_RADIUS, AXIS_HEAD_LENGTH, 12);
  const ringPositions = new Float32Array(RING_SEGMENTS * 3);
  for (let i = 0; i < RING_SEGMENTS; i++) {
    const angle = i / RING_SEGMENTS * Math.PI * 2;
    ringPositions[i * 3] = Math.cos(angle) * RING_RADIUS;
    ringPositions[i * 3 + 1] = 0;
    ringPositions[i * 3 + 2] = Math.sin(angle) * RING_RADIUS;
  }
  const ringGeometry = new THREE.BufferGeometry();
  ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3));
  const originGeometry = new THREE.SphereGeometry(3.4, 10, 6);
  geometries.add(shaftGeometry);
  geometries.add(headGeometry);
  geometries.add(ringGeometry);
  geometries.add(originGeometry);

  const originMaterial = new THREE.MeshBasicMaterial({
    color: '#d7d2c4',
    transparent: true,
    opacity: 0.6,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  materials.add(originMaterial);
  const origin = new THREE.Mesh(originGeometry, originMaterial);
  configureOverlay(origin, OVERLAY_RENDER_ORDER);
  axesRoot.add(origin);

  const axes = AXIS_DEFINITIONS.map((definition) => {
    const axisMaterial = new THREE.MeshBasicMaterial({
      color: definition.color,
      transparent: true,
      opacity: NEUTRAL_OPACITY,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const ringMaterial = new THREE.LineBasicMaterial({
      color: definition.color,
      transparent: true,
      opacity: NEUTRAL_OPACITY * RING_OPACITY_RATIO,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const labelTexture = createLabelTexture(definition.label, definition.color);
    const labelMaterial = new THREE.SpriteMaterial({
      map: labelTexture,
      transparent: true,
      opacity: NEUTRAL_OPACITY,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    materials.add(axisMaterial);
    materials.add(ringMaterial);
    materials.add(labelMaterial);
    textures.add(labelTexture);

    const group = new THREE.Group();
    group.quaternion.copy(definition.quaternion);

    const shaft = new THREE.Mesh(shaftGeometry, axisMaterial);
    shaft.position.y = (AXIS_LENGTH - AXIS_HEAD_LENGTH) / 2;
    configureOverlay(shaft, OVERLAY_RENDER_ORDER);

    const head = new THREE.Mesh(headGeometry, axisMaterial);
    head.position.y = AXIS_LENGTH - AXIS_HEAD_LENGTH / 2;
    configureOverlay(head, OVERLAY_RENDER_ORDER);

    const ring = new THREE.LineLoop(ringGeometry, ringMaterial);
    configureOverlay(ring, OVERLAY_RENDER_ORDER);

    const label = new THREE.Sprite(labelMaterial);
    label.position.y = AXIS_LENGTH + LABEL_GAP;
    label.scale.set(LABEL_SIZE, LABEL_SIZE, 1);
    configureOverlay(label, OVERLAY_RENDER_ORDER);

    group.add(shaft, head, ring, label);
    axesRoot.add(group);
    return {
      material: axisMaterial,
      ringMaterial,
      labelMaterial,
      opacity: NEUTRAL_OPACITY,
      target: NEUTRAL_OPACITY,
    };
  });

  const actualArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 0),
    AXIS_LENGTH + 16,
    0xf2b13c,
    14,
    8,
  );
  actualArrow.visible = false;
  actualArrow.traverse((object) => {
    configureOverlay(object, ARROW_RENDER_ORDER);
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      object.material.transparent = true;
      object.material.opacity = 0.95;
      object.material.depthTest = false;
      object.material.depthWrite = false;
      object.material.toneMapped = false;
      materials.add(object.material);
    }
  });
  axesRoot.add(actualArrow);

  const matrix = new THREE.Matrix4();
  const rotationMatrix = new THREE.Matrix4();
  const poseQuaternion = new THREE.Quaternion();
  const inversePoseQuaternion = new THREE.Quaternion();
  const pivot = new THREE.Vector3();
  const worldAxis = new THREE.Vector3();
  const localAxis = new THREE.Vector3();

  let disposed = false;
  let lastUpdate = 0;
  let lastRotationAt = 0;
  let activeAxisIndex = -1;

  function applyAxisOpacity(axis) {
    axis.material.opacity = axis.opacity;
    axis.ringMaterial.opacity = axis.opacity * RING_OPACITY_RATIO;
    axis.labelMaterial.opacity = axis.opacity;
  }

  function setTargets(activeIndex) {
    for (let i = 0; i < axes.length; i++) {
      axes[i].target = activeIndex < 0
        ? NEUTRAL_OPACITY
        : i === activeIndex ? ACTIVE_OPACITY : FADED_OPACITY;
    }
  }

  function syncPose() {
    const root = model.geometryRoot;
    root.updateWorldMatrix(true, false);
    matrix.copy(root.matrixWorld);
    pivot.copy(PIVOT_LOCAL).applyMatrix4(matrix);
    rotationMatrix.extractRotation(matrix);
    poseQuaternion.setFromRotationMatrix(rotationMatrix);
    const elements = matrix.elements;
    const scaleX = Math.hypot(elements[0], elements[1], elements[2]);
    const scaleY = Math.hypot(elements[4], elements[5], elements[6]);
    const scaleZ = Math.hypot(elements[8], elements[9], elements[10]);
    const scale = (scaleX + scaleY + scaleZ) / 3;
    axesRoot.position.copy(pivot);
    axesRoot.quaternion.copy(poseQuaternion);
    axesRoot.scale.setScalar(scale > AXIS_EPSILON ? scale : 1);
  }

  function update(now) {
    if (disposed || !axesRoot.visible) return;
    syncPose();
    const elapsed = lastUpdate ? Math.min(0.1, Math.max(0, (now - lastUpdate) / 1000)) : 1 / 60;
    lastUpdate = now;
    const blend = 1 - Math.exp(-elapsed / OPACITY_SETTLE_SECONDS);
    for (let i = 0; i < axes.length; i++) {
      const axis = axes[i];
      const difference = axis.target - axis.opacity;
      if (Math.abs(difference) <= 0.001) {
        if (axis.opacity !== axis.target) {
          axis.opacity = axis.target;
          applyAxisOpacity(axis);
        }
      } else {
        axis.opacity += difference * blend;
        applyAxisOpacity(axis);
      }
    }
  }

  function rotation(delta) {
    if (disposed || !axesRoot.visible) return;
    const angle = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
    if (!(angle > AXIS_EPSILON)) return;
    const sign = delta.w < 0 ? -1 : 1;
    worldAxis.set(delta.x * sign, delta.y * sign, delta.z * sign);
    if (worldAxis.lengthSq() <= AXIS_EPSILON * AXIS_EPSILON) return;
    worldAxis.normalize();

    // The model has already applied this delta. Refresh its world pose so the axis is
    // expressed in the same local basis the renderer is about to draw.
    model.geometryRoot.updateWorldMatrix(true, false);
    rotationMatrix.extractRotation(model.geometryRoot.matrixWorld);
    poseQuaternion.setFromRotationMatrix(rotationMatrix);
    inversePoseQuaternion.copy(poseQuaternion).invert();
    localAxis.copy(worldAxis).applyQuaternion(inversePoseQuaternion);
    if (localAxis.lengthSq() <= AXIS_EPSILON * AXIS_EPSILON) return;
    localAxis.normalize();

    const absX = Math.abs(localAxis.x);
    const absY = Math.abs(localAxis.y);
    const absZ = Math.abs(localAxis.z);
    let activeIndex = 0;
    let best = absX;
    if (absY > best) {
      activeIndex = 1;
      best = absY;
    }
    if (absZ > best) activeIndex = 2;

    actualArrow.setDirection(localAxis);
    actualArrow.visible = true;
    setTargets(activeIndex);
    const now = performance.now();
    const axisChanged = activeIndex !== activeAxisIndex;
    activeAxisIndex = activeIndex;
    // A new drag or a changed dominant axis should read instantly, not ramp in.
    if (lastRotationAt === 0 || axisChanged || now - lastRotationAt > 120) {
      for (let i = 0; i < axes.length; i++) {
        axes[i].opacity = axes[i].target;
        applyAxisOpacity(axes[i]);
      }
    }
    lastRotationAt = now;
  }

  function endRotation() {
    if (disposed) return;
    actualArrow.visible = false;
    lastRotationAt = 0;
    activeAxisIndex = -1;
    setTargets(-1);
  }

  function setVisible(visible) {
    if (disposed) return;
    const next = Boolean(visible);
    axesRoot.visible = next;
    if (!next) {
      actualArrow.visible = false;
      lastRotationAt = 0;
      activeAxisIndex = -1;
      setTargets(-1);
      for (const axis of axes) {
        axis.opacity = NEUTRAL_OPACITY;
        axis.target = NEUTRAL_OPACITY;
        applyAxisOpacity(axis);
      }
      return;
    }
    lastUpdate = 0;
    activeAxisIndex = -1;
    setTargets(-1);
    syncPose();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(axesRoot);
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
    textures.clear();
    materials.clear();
    geometries.clear();
    axesRoot.clear();
  }

  return {
    setVisible,
    rotation,
    endRotation,
    update,
    dispose,
  };
}
