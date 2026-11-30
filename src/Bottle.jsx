import React, { useEffect, useRef } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';

// Adjacent strips share edge colors so lighting reads as smooth glass, not ribs.
const glassColor = angle => `hsl(69 23% ${10 + 7 * Math.pow((Math.cos(angle - 0.7) + 1) / 2, 5)}%)`;
const facets = Array.from({ length: 64 }, (_, i) => ({
  angle: i * 5.625,
  glass: `linear-gradient(90deg, ${glassColor((i - 0.5) / 64 * Math.PI * 2)}, ${glassColor((i + 0.5) / 64 * Math.PI * 2)})`,
}));
const labelSlices = Array.from({ length: 18 }, (_, i) => i);
const shaderContext = { preserveDrawingBuffer: true };

function WrappedLabel({ wine, reducedMotion }) {
  const wrapper = useRef(null);
  const shader = useRef(null);

  useEffect(() => {
    // One shader supplies a shared texture for all curved strips.
    let captured = false;
    const capture = () => {
      if (reducedMotion && captured) return;
      const canvas = shader.current?.querySelector('canvas');
      if (!canvas || !canvas.width || !canvas.height) return;
      wrapper.current.style.setProperty('--label-art', `url("${canvas.toDataURL()}")`);
      captured = true;
    };
    const timer = setInterval(capture, 100);
    return () => clearInterval(timer);
  }, [wine.id, reducedMotion]);

  return <div ref={wrapper} className="label-wrap">
    <div ref={shader} className="shader-source">
      <MeshGradient {...wine.label} speed={reducedMotion ? 0 : 0.12} webGlContextAttributes={shaderContext} minPixelRatio={1} maxPixelCount={48000} style={{ width: 200, height: 234 }} />
    </div>
    {[false, true].map(back => labelSlices.map(i =>
      <div className="label-strip" key={`${back}-${i}`} style={{ transform: `rotateY(${(back ? 180 : 0) + (i - 8.5) * 5.625}deg) translateZ(55.4px)` }}>
        <div className={`label ${back ? 'label-back' : 'label-front'}`} style={{ left: `${-i * 5.55}px` }}>
          {back ? <>
            <span className="label-eyebrow">{wine.name}</span>
            <span className="back-flower">✳</span>
            <p>{wine.tastingNote}</p>
            <span className="label-bottom">GOOD WINE. GOOD COMPANY.</span>
          </> : <>
            <div className="label-art" style={{ backgroundColor: wine.label.colors[0] }} />
            <span className="label-eyebrow">A LITTLE DISCOVERY</span>
            <strong>{wine.name}</strong>
            <span className="label-style">{wine.style}</span>
            <span className="label-bottom">{wine.vintage || 'CELLAR SELECTION'} · 750 ML</span>
          </>}
        </div>
      </div>
    ))}
  </div>;
}

export default function Bottle({ wine, revealed = false, reducedMotion = false, rotation = 0 }) {
  return <div className="bottle" style={{ transform: `rotateY(${rotation}deg)` }} aria-hidden="true">
    {facets.map(({ angle, glass }) => <div className="bottle-facet" key={angle} style={{ '--angle': `${angle}deg`, '--glass': glass }}>
      <i className="body-glass" /><i className="shoulder-glass" /><i className="neck-glass" /><i className="foil" />
    </div>)}
    <div className="bottle-base"><span /></div>
    <div className="bottle-top" />
    {revealed && <WrappedLabel wine={wine} reducedMotion={reducedMotion} />}
  </div>;
}
