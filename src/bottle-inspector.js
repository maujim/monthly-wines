import * as THREE from 'three';

// Profile boundaries from the lathe: heel/knurl ends at 18, body taper starts at 216, neck at 307.
const BASE_TOP = 18;
const BODY_TOP = 216;
const SHOULDER_TOP = 307;
const AXIS_EPSILON = 1e-6;

function regionForY(y) {
  if (y < BASE_TOP) return 'base';
  if (y < BODY_TOP) return 'body';
  if (y < SHOULDER_TOP) return 'shoulder';
  return 'neck';
}

function round(value, places = 3) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function plainVector(vector) {
  return [round(vector.x), round(vector.y), round(vector.z)];
}

export function createBottleInspector({ camera, root, container, onInspect }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const meshWorld = new THREE.Matrix4();
  const instanceMatrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const containerNormalMatrix = new THREE.Matrix3();
  const worldNormal = new THREE.Vector3();
  const localPoint = new THREE.Vector3();
  const localNormal = new THREE.Vector3();
  const rotationVector = new THREE.Vector3();

  let currentHit = null;
  let rotationAxis = null;
  let angleDegrees = null;
  let disposed = false;

  function isVisible(object) {
    let node = object;
    while (node) {
      if (!node.visible) return false;
      if (node === root) break;
      node = node.parent;
    }
    return true;
  }

  function emit() {
    if (disposed) return null;
    const payload = {
      hit: Boolean(currentHit?.hit),
      region: currentHit?.hit ? currentHit.region : null,
      point: currentHit?.hit ? currentHit.point : null,
      normal: currentHit?.hit ? currentHit.normal : null,
      surfaceAxis: currentHit?.hit ? currentHit.surfaceAxis : null,
      rotationAxis: rotationAxis ? [rotationAxis[0], rotationAxis[1], rotationAxis[2]] : null,
      angleDegrees,
    };
    onInspect?.(payload);
    return payload;
  }

  function inspect(clientX, clientY, bounds) {
    if (disposed) return null;
    const { left, top, width, height } = bounds;
    if (!(width > 0) || !(height > 0)) return null;

    pointer.set(((clientX - left) / width) * 2 - 1, -((clientY - top) / height) * 2 + 1);

    camera.updateMatrixWorld();
    root.updateWorldMatrix(true, true);
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObject(root, true);
    let intersection = null;
    for (let i = 0; i < hits.length; i++) {
      const candidate = hits[i];
      if (!candidate.face || !candidate.object?.isMesh) continue;
      if (!isVisible(candidate.object)) continue;
      intersection = candidate;
      break;
    }

    if (!intersection) {
      currentHit = { hit: false };
      return emit();
    }

    const hitObject = intersection.object;

    // World normal, including per-instance transforms for the knurling ribs.
    if (hitObject.isInstancedMesh && intersection.instanceId != null) {
      hitObject.getMatrixAt(intersection.instanceId, instanceMatrix);
      meshWorld.multiplyMatrices(hitObject.matrixWorld, instanceMatrix);
    } else {
      meshWorld.copy(hitObject.matrixWorld);
    }
    normalMatrix.getNormalMatrix(meshWorld);
    worldNormal.copy(intersection.face.normal).applyMatrix3(normalMatrix).normalize();

    // Report in container-local bottle coordinates (y 0..378), never outer-group space.
    localPoint.copy(intersection.point);
    container.worldToLocal(localPoint);
    containerNormalMatrix.getNormalMatrix(container.matrixWorld).invert();
    localNormal.copy(worldNormal).applyMatrix3(containerNormalMatrix).normalize();

    const ax = Math.abs(localNormal.x);
    const ay = Math.abs(localNormal.y);
    const az = Math.abs(localNormal.z);
    let surfaceAxis;
    if (ax >= ay && ax >= az) surfaceAxis = [localNormal.x < 0 ? -1 : 1, 0, 0];
    else if (ay >= az) surfaceAxis = [0, localNormal.y < 0 ? -1 : 1, 0];
    else surfaceAxis = [0, 0, localNormal.z < 0 ? -1 : 1];

    currentHit = {
      hit: true,
      region: regionForY(localPoint.y),
      point: plainVector(localPoint),
      normal: plainVector(localNormal),
      surfaceAxis,
    };
    return emit();
  }

  // model.setRotationObserver target: receives the model's reused screen-space arcball delta
  // quaternion from the real applyRotation path (valid only synchronously) and copies what it
  // needs immediately. Shortest-arc canonicalization for w < 0.
  function rotation(delta) {
    if (disposed || !delta) return;
    const radians = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
    if (!(radians > AXIS_EPSILON)) return;
    const sign = delta.w < 0 ? -1 : 1;
    rotationVector.set(delta.x * sign, delta.y * sign, delta.z * sign);
    if (rotationVector.lengthSq() <= AXIS_EPSILON) return;
    rotationVector.normalize();
    rotationAxis = [
      round(rotationVector.x, 4),
      round(rotationVector.y, 4),
      round(rotationVector.z, 4),
    ];
    angleDegrees = round(THREE.MathUtils.radToDeg(radians), 2);
    emit();
  }

  function dispose() {
    disposed = true;
    currentHit = null;
    rotationAxis = null;
    angleDegrees = null;
    // No listeners owned here; the caller clears model.setRotationObserver(null).
  }

  return { inspect, rotation, dispose };
}
