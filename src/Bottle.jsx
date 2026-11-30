import React, { useLayoutEffect, useRef } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { createBottleScene } from './bottle-scene';

const shaderContext = { preserveDrawingBuffer: true };

export default function Bottle({ wine, revealed = false, reducedMotion = false, rotation = 0, motion = 'parked' }) {
  const host = useRef(null);
  const scene = useRef(null);

  useLayoutEffect(() => {
    scene.current = createBottleScene(host.current, { wine, revealed, reducedMotion, motion });
    return () => { scene.current.dispose(); scene.current = null; };
  }, [wine, revealed, reducedMotion]);

  useLayoutEffect(() => { scene.current.setRotation(rotation); }, [rotation, wine, revealed, reducedMotion]);
  useLayoutEffect(() => { scene.current.setMotion(motion); }, [motion, wine, revealed, reducedMotion]);

  return <div className="bottle" aria-hidden="true">
    <div ref={host} className="bottle-canvas" />
    {revealed && <div className="shader-source">
      <MeshGradient {...wine.label} speed={reducedMotion ? 0 : 0.12} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>}
  </div>;
}
