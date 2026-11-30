import React, { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { createCellarScene } from './cellar-scene';

const shaderContext = { preserveDrawingBuffer: true };

export default function Cellar({ wines, rack, slots, selectedWine, reducedMotion, orientation = 'base', style = 'clay', shelfView, ref }) {
  const host = useRef(null);
  const scene = useRef(null);
  const artwork = useRef(null);

  useLayoutEffect(() => {
    const controller = createCellarScene(host.current, {
      wines,
      rack: rack.current,
      slots: slots.current,
      reducedMotion,
      orientation,
      style,
      shelfView,
    });
    scene.current = controller;
    return () => {
      controller.dispose();
      if (scene.current === controller) scene.current = null;
    };
  }, [wines, style, shelfView]);

  useLayoutEffect(() => {
    scene.current?.setOrientation(orientation);
  }, [orientation]);

  useLayoutEffect(() => {
    if (!scene.current) return;
    if (selectedWine) scene.current.selectWine(selectedWine, artwork.current);
    else scene.current.clearSelection();
  }, [selectedWine, style, shelfView]);

  useImperativeHandle(ref, () => scene.current, [wines, style, shelfView]);

  return <>
    <div ref={host} className="cellar-scene-home" aria-hidden="true" />
    {selectedWine && <div ref={artwork} className="shader-source cellar-artwork">
      <MeshGradient {...selectedWine.label} speed={reducedMotion ? 0 : 0.12} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>}
  </>;
}
