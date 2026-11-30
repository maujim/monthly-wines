import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Bottle from './Bottle';
import { collection } from './data';

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return reduced;
}

function WineView({ wine, origin, onClose, reducedMotion }) {
  const panel = useRef(null);
  const carrier = useRef(null);
  const closeButton = useRef(null);
  const drag = useRef(null);
  const busy = useRef(true);
  const [rotation, setRotation] = useState(0);
  const [phase, setPhase] = useState('opening');

  function journey(returning) {
    const rect = carrier.current.getBoundingClientRect();
    const dx = origin.x - rect.x;
    const dy = origin.y - rect.y;
    const parked = `translate3d(${dx}px, ${dy}px, 0) scale(.78) rotateX(90deg)`;
    const pulled = `translate3d(${dx}px, ${dy - 26}px, 100px) scale(1.12) rotateX(90deg)`;
    const upright = 'translate3d(0, 0, 0) scale(1) rotateX(0deg)';
    const frames = returning
      ? [{ transform: upright }, { transform: pulled, offset: .7 }, { transform: parked }]
      : [{ transform: parked }, { transform: pulled, offset: .35 }, { transform: upright }];
    return carrier.current.animate(frames, { duration: reducedMotion ? 1 : 1300, easing: 'cubic-bezier(.22,.7,.2,1)', fill: 'both' });
  }

  useLayoutEffect(() => {
    closeButton.current.focus({ preventScroll: true });
    const animation = journey(false);
    animation.finished.then(() => { animation.cancel(); busy.current = false; setPhase('open'); }).catch(() => {});
    return () => animation.cancel();
  }, []);

  async function close() {
    if (busy.current) return;
    busy.current = true;
    setPhase('closing');
    setRotation(0);
    panel.current.scrollTop = 0;
    // Commit the forward-facing reset before moving neck-first into the recess.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const animation = journey(true);
    await animation.finished;
    onClose();
  }

  function keyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      drag.current = null;
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [closeButton.current, panel.current.querySelector('[role="slider"]')];
    const index = controls.indexOf(document.activeElement);
    event.preventDefault();
    controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
  }

  return <div className={`wine-overlay ${phase}`} ref={panel} role="dialog" aria-modal="true" aria-labelledby="wine-name" onKeyDown={keyDown}>
    <div className="wine-sheet">
      <div className="wine-toolbar"><span>A LITTLE DISCOVERY</span><button ref={closeButton} className="close-button" onClick={close}>Close <span aria-hidden="true">×</span></button></div>
      <div className="bottle-stage" role="slider" tabIndex={0} aria-label="Rotate bottle" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round((rotation % 360 + 360) % 360)} aria-valuetext={`${Math.round((rotation % 360 + 360) % 360)} degrees. Use left and right arrow keys to turn.`}
        onKeyDown={event => {
          if (busy.current) return;
          if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) {
            event.preventDefault();
            setRotation(value => event.key === 'Home' ? 0 : value + (event.key === 'ArrowRight' ? 15 : -15));
          }
        }}
        onPointerDown={event => {
          if (busy.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
          drag.current = { x: event.clientX, rotation };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => { if (drag.current) setRotation(drag.current.rotation + (event.clientX - drag.current.x) * 1.2); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <div className="bottle-shadow" />
        <div ref={carrier} className="bottle-carrier"><Bottle wine={wine} revealed reducedMotion={reducedMotion} rotation={rotation} /></div>
      </div>
      <p className="rotate-hint"><span aria-hidden="true">↔</span> Drag to rotate</p>
      <section className="wine-details">
        <h2 id="wine-name">{wine.name}</h2>
        <p className="wine-description">{wine.description}</p>
        <dl><div><dt>Style</dt><dd>{wine.style}</dd></div>{wine.region && <div><dt>Region</dt><dd>{wine.region}</dd></div>}{wine.vintage && <div><dt>Vintage</dt><dd>{wine.vintage}</dd></div>}</dl>
        <p className="closing-note">A bottle is better with a story.<br />And someone to share it with.</p>
      </section>
    </div>
  </div>;
}

export default function App() {
  const [view, setView] = useState({ state: 'cellar' });
  const slots = useRef(new Map());
  const savedScroll = useRef(0);
  const reducedMotion = useReducedMotion();
  const selected = view.state === 'wine';

  function open(wine) {
    if (selected) return;
    const button = slots.current.get(wine.id);
    const rect = button.getBoundingClientRect();
    savedScroll.current = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${savedScroll.current}px`;
    document.body.style.width = '100%';
    setView({ state: 'wine', wine, origin: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } });
  }

  function close() {
    const button = slots.current.get(view.wine.id);
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    setView({ state: 'cellar' });
    requestAnimationFrame(() => {
      window.scrollTo(0, savedScroll.current);
      button.focus({ preventScroll: true });
    });
  }

  return <>
    <main className={`cellar ${selected ? 'is-dimmed' : ''}`} inert={selected}>
      <header className="cellar-header">
        <div className="brand-mark" aria-hidden="true">✳</div>
        <p className="eyebrow">GOOD WINE. A LITTLE MYSTERY.</p>
        <h1>{collection.title}<span aria-hidden="true">.</span></h1>
        {collection.eventName && <p className="event-name">{collection.eventName}</p>}
        <p className="intro">{collection.intro || <>Pick a bottle. Pull it out.<br />See what speaks to you.</>}</p>
      </header>
      <div className="rack" aria-label="Unidentified wine bottles">
        {collection.wines.map((wine, i) => <button className={`slot ${selected && view.wine.id === wine.id ? 'is-empty' : ''}`} key={wine.id} ref={element => { if (element) slots.current.set(wine.id, element); else slots.current.delete(wine.id); }} aria-label={`Pull out bottle ${['one', 'two', 'three', 'four', 'five', 'six'][i] || i + 1}`} onClick={() => open(wine)}>
          <span className="recess" /><span className="resting-bottle"><Bottle wine={wine} /></span>
        </button>)}
      </div>
      <footer className="cellar-footer"><span className="footer-rule" /><p>NO WRONG CHOICES.<br />JUST NEW FAVOURITES.</p><span className="footer-rule" /></footer>
    </main>
    {selected && <WineView key={view.wine.id} wine={view.wine} origin={view.origin} onClose={close} reducedMotion={reducedMotion} />}
  </>;
}
