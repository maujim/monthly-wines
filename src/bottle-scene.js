import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BOTTLE_FRAME, createBottleModel } from './bottle-model';

export function createBottleLighting(renderer, scene) {
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentMap = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentMap.texture;
  scene.environmentIntensity = 0.4;
  environment.dispose();
  pmrem.dispose();
  const hemisphere = new THREE.HemisphereLight(0xfff6df, 0x423f27, 1.1);
  scene.add(hemisphere);
  const key = new THREE.DirectionalLight(0xfff5de, 0.9);
  key.position.set(-150, 280, 350);
  scene.add(key);
  return {
    key,
    dispose() {
      scene.remove(hemisphere, key);
      scene.environment = null;
      environmentMap.dispose();
    },
  };
}

export function createBottleScene(host, { wine, revealed, reducedMotion, motion, artwork, orientation = 'base', settings }) {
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
  const lighting = createBottleLighting(renderer, scene);
  const model = createBottleModel({
    wine,
    revealed,
    reducedMotion,
    motion,
    artwork,
    orientation,
    settings,
    anisotropy: renderer.capabilities.getMaxAnisotropy(),
  });
  scene.add(model.object);

  let frame;
  const draw = now => {
    const complete = model.update(now);
    renderer.render(scene, camera);
    // Recesses are static; only the selected bottle needs a render loop.
    if (revealed) frame = requestAnimationFrame(draw);
    if (complete) complete();
  };
  draw(performance.now());

  function renderOnce() {
    const complete = model.update(performance.now());
    renderer.render(scene, camera);
    if (complete) complete();
  }

  return {
    setSettings(next) { model.setSettings(next); renderOnce(); },
    beginRotation(...args) { model.beginRotation(...args); },
    rotateTo(...args) { model.rotateTo(...args); },
    endRotation() { model.endRotation(); },
    rotateBy(...args) { model.rotateBy(...args); },
    showBack(...args) { return model.showBack(...args); },
    resetRotation() { model.resetRotation(); },
    setMotion(value, now = performance.now()) { model.setMotion(value, now); },
    dispose() {
      cancelAnimationFrame(frame);
      model.dispose();
      lighting.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
