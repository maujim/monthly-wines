import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { createCellarScene } from './cellar-scene';

const shaderContext = { preserveDrawingBuffer: true };

// Parked wooden previews need the wine's real MeshGradient artwork without
// keeping a shader context alive. Render the same label props at speed 0 and
// the deterministic `frame`, copy the pixels, then let the shader unmount.
function LabelArtworkCapture({ wine, onCapture }) {
  const host = useRef(null);

  useEffect(() => {
    let frame = 0;
    const capture = () => {
      const shaderHost = host.current?.querySelector('[data-paper-shader]');
      const mount = shaderHost?.paperShaderMount;
      const source = host.current?.querySelector('canvas');
      if (mount && source?.width && source?.height) {
        mount.render(performance.now());
        const snapshot = document.createElement('canvas');
        snapshot.width = source.width;
        snapshot.height = source.height;
        snapshot.getContext('2d').drawImage(source, 0, 0);
        onCapture(wine.id, snapshot);
        return;
      }
      frame = requestAnimationFrame(capture);
    };
    frame = requestAnimationFrame(capture);
    return () => cancelAnimationFrame(frame);
  }, [onCapture, wine.id]);

  return (
    <div ref={host} className="shader-source" aria-hidden="true">
      <MeshGradient {...wine.label} speed={0} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>
  );
}

export default function Cellar({ wines, rack, slots, selectedWine, reducedMotion, orientation = 'base', style = 'clay', shelfView, ref }) {
  const host = useRef(null);
  const scene = useRef(null);
  const artwork = useRef(null);
  const previewArtwork = useRef(new Map());
  const [pendingArtwork, setPendingArtwork] = useState([]);

  const captureArtwork = useCallback((wineId, canvas) => {
    previewArtwork.current.set(wineId, canvas);
    scene.current?.setLabelArtwork(wineId, canvas);
    setPendingArtwork(queue => queue.filter(wine => wine.id !== wineId));
  }, []);

  useEffect(() => {
    if (style !== 'wood') {
      setPendingArtwork([]);
      return;
    }
    setPendingArtwork(wines.filter(wine => !previewArtwork.current.has(wine.id)));
  }, [wines, style]);

  useLayoutEffect(() => {
    const controller = createCellarScene(host.current, {
      wines,
      rack: rack.current,
      slots: slots.current,
      reducedMotion,
      orientation,
      style,
      shelfView,
      previewArtwork: previewArtwork.current,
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
    {style === 'wood' && pendingArtwork.map(wine => (
      <LabelArtworkCapture key={wine.id} wine={wine} onCapture={captureArtwork} />
    ))}
    {selectedWine && <div ref={artwork} className="shader-source cellar-artwork">
      <MeshGradient {...selectedWine.label} speed={reducedMotion ? 0 : 0.12} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>}
  </>;
}
