import React from 'react';
import { MeshGradient } from '@paper-design/shaders-react';

const facets = Array.from({ length: 32 }, (_, i) => i);

export default function Bottle({ wine, revealed = false, reducedMotion = false, rotation = 0 }) {
  return <div className="bottle" style={{ transform: `rotateY(${rotation}deg)` }} aria-hidden="true">
    {facets.map(i => <div className="bottle-facet" key={i} style={{ '--angle': `${i * 11.25}deg`, '--glass': `hsl(69 25% ${9 + 8 * Math.pow(Math.cos(i / 32 * Math.PI * 2 - 0.7), 8)}%)` }}>
      <i className="body-glass" /><i className="shoulder-glass" /><i className="neck-glass" /><i className="foil" />
    </div>)}
    <div className="bottle-base"><span /></div>
    <div className="bottle-top" />
    {revealed && <>
      <div className="label label-front">
        <div className="label-art" style={{ background: wine.label.colors[0] }}>
          <MeshGradient {...wine.label} speed={reducedMotion ? 0 : 0.12} style={{ width: '100%', height: '100%' }} />
        </div>
        <span className="label-eyebrow">A LITTLE DISCOVERY</span>
        <strong>{wine.name}</strong>
        <span className="label-style">{wine.style}</span>
        <span className="label-bottom">{wine.vintage || 'CELLAR SELECTION'} · 750 ML</span>
      </div>
      <div className="label label-back">
        <span className="label-eyebrow">{wine.name}</span>
        <span className="back-flower">✳</span>
        <p>{wine.tastingNote}</p>
        <span className="label-bottom">GOOD WINE. GOOD COMPANY.</span>
      </div>
    </>}
  </div>;
}
