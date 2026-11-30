import React, { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { BOTTLE_FRAME, createBottleScene } from './bottle-scene';

const shaderContext = { preserveDrawingBuffer: true };

export default function Bottle({ wine, revealed = false, reducedMotion = false, motion = 'parked', ref }) {
  const host = useRef(null);
  const scene = useRef(null);
  const artwork = useRef(null);

  useLayoutEffect(() => {
    const bottle = createBottleScene(host.current, { wine, revealed, reducedMotion, motion, artwork: artwork.current });
    scene.current = bottle;
    return () => bottle.dispose();
  }, [wine, revealed, reducedMotion]);

  useImperativeHandle(ref, () => scene.current, [wine, revealed, reducedMotion]);
  useLayoutEffect(() => { scene.current.setMotion(motion); }, [motion, wine, revealed, reducedMotion]);

  return <div className="bottle" aria-hidden="true" style={{ '--bottle-width': `${BOTTLE_FRAME.width}px`, '--bottle-height': `${BOTTLE_FRAME.height}px`, '--bottle-above-base': `${BOTTLE_FRAME.aboveBase}px` }}>
    <div ref={host} className="bottle-canvas" />
    {revealed && <div ref={artwork} className="shader-source">
      <MeshGradient {...wine.label} speed={reducedMotion ? 0 : 0.12} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>}
  </div>;
}
