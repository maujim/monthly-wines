import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Bottle from './Bottle';
import { collection } from './data';
import { winePath } from './routes';

function routeFromLocation() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { state: 'cellar' };
  const wine = collection.wines.find(record => winePath(record) === path);
  return wine ? { state: 'wine', wine } : { state: 'not-found' };
}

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
  const busy = useRef(Boolean(origin));
  const viewScale = useRef(1);
  const model = useRef(null);
  const [phase, setPhase] = useState(origin ? 'opening' : 'open');

  function journey(returning) {
    const rect = carrier.current.getBoundingClientRect();
    const slot = returning ? origin.button.getBoundingClientRect() : null;
    const dx = (slot ? slot.x + slot.width / 2 : origin.x) - rect.x;
    const dy = (slot ? slot.y + slot.height / 2 : origin.y) - rect.y;
    const scale = returning ? Number(getComputedStyle(origin.button).getPropertyValue('--slot-scale')) || origin.scale : origin.scale;
    const parked = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
    const pulled = `translate3d(${dx}px, ${dy - 26}px, 100px) scale(1.12)`;
    const upright = `translate3d(0, 0, 0) scale(${viewScale.current})`;
    const frames = returning
      ? [{ transform: upright }, { transform: pulled, offset: .7 }, { transform: parked }]
      : [{ transform: parked }, { transform: pulled, offset: .35 }, { transform: upright }];
    return carrier.current.animate(frames, { duration: reducedMotion ? 1 : 1300, easing: 'cubic-bezier(.22,.7,.2,1)', fill: 'both' });
  }

  useLayoutEffect(() => {
    const stage = panel.current.querySelector('.bottle-stage');
    const fit = () => {
      viewScale.current = 0.91 * Math.max(0.1, Math.min((stage.clientHeight - 24) / 400, (stage.clientWidth - 12) / 180));
      carrier.current.style.setProperty('--view-scale', viewScale.current);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    closeButton.current.focus({ preventScroll: true });
    if (!origin) return;
    const animation = journey(false);
    animation.finished.then(() => { animation.cancel(); busy.current = false; setPhase('open'); }).catch(() => {});
    return () => animation.cancel();
  }, []);

  async function close() {
    if (busy.current) return;
    busy.current = true;
    setPhase('closing');
    model.current.resetRotation();
    if (!origin) { onClose(); return; }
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
    const controls = [closeButton.current, panel.current.querySelector('.bottle-stage')];
    const index = controls.indexOf(document.activeElement);
    event.preventDefault();
    controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
  }

  return <div className={`wine-overlay ${phase}`} ref={panel} role="dialog" aria-modal="true" aria-labelledby="wine-name" onKeyDown={keyDown}>
    <div className="wine-sheet">
      <div className="wine-toolbar"><button ref={closeButton} className="close-button" aria-label="Close" onClick={close}><span aria-hidden="true">×</span></button></div>
      <div className="bottle-stage" role="group" tabIndex={0} aria-label="Rotate bottle freely. Drag in any direction, use arrow keys, or press Home to reset." aria-roledescription="3D model"
        onKeyDown={event => {
          if (busy.current) return;
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) {
            event.preventDefault();
            if (event.key === 'Home') model.current.resetRotation();
            else model.current.rotateBy(event.key === 'ArrowRight' ? 20 : event.key === 'ArrowLeft' ? -20 : 0, event.key === 'ArrowDown' ? 20 : event.key === 'ArrowUp' ? -20 : 0);
          }
        }}
        onPointerDown={event => {
          if (busy.current || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
          drag.current = event.pointerId;
          model.current.beginRotation(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => { if (drag.current === event.pointerId) model.current.rotateTo(event.clientX, event.clientY); }}
        onPointerUp={() => { drag.current = null; model.current.endRotation(); }} onPointerCancel={() => { drag.current = null; model.current.endRotation(); }}>
        <div className="bottle-shadow" />
        <div ref={carrier} className="bottle-carrier"><Bottle ref={model} wine={wine} revealed reducedMotion={reducedMotion} motion={phase} /></div>
      </div>
      <section className="wine-details">
        <h2 id="wine-name">{wine.name}</h2>
        <p className="wine-meta">{[wine.color, wine.region, wine.vintage].filter(Boolean).join(' · ')}</p>
      </section>
    </div>
  </div>;
}

export default function App() {
  const [view, setView] = useState(routeFromLocation);
  const slots = useRef(new Map());
  const savedScroll = useRef(0);
  const returnFocus = useRef(null);
  const reducedMotion = useReducedMotion();
  const selected = view.state === 'wine';
  const cellarVisible = view.state === 'cellar' || Boolean(view.origin);

  useEffect(() => {
    const navigate = () => {
      if (view.state === 'wine') returnFocus.current = view.wine.id;
      setView(routeFromLocation());
    };
    window.addEventListener('popstate', navigate);
    return () => window.removeEventListener('popstate', navigate);
  }, [view]);

  useLayoutEffect(() => {
    if (!selected) return;
    savedScroll.current = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${savedScroll.current}px`;
    document.body.style.width = '100%';
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, savedScroll.current);
    };
  }, [selected]);

  useLayoutEffect(() => {
    // Size the base to the actual recess, including short landscape viewports.
    const observer = new ResizeObserver(entries => {
      for (const { target, contentRect } of entries) {
        const scale = Math.max(0.1, Math.min(0.78, (contentRect.width - 16) / 112, (contentRect.height - 16) / 112));
        target.style.setProperty('--slot-scale', scale);
      }
    });
    slots.current.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [cellarVisible]);

  useLayoutEffect(() => {
    if (!selected && returnFocus.current) {
      window.scrollTo(0, savedScroll.current);
      slots.current.get(returnFocus.current)?.focus({ preventScroll: true });
      returnFocus.current = null;
    }
  }, [selected]);

  function open(wine) {
    if (selected) return;
    const button = slots.current.get(wine.id);
    const rect = button.getBoundingClientRect();
    history.pushState({ fromCellar: true }, '', winePath(wine));
    setView({ state: 'wine', wine, origin: { button, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, scale: Number(getComputedStyle(button).getPropertyValue('--slot-scale')) || 0.78 } });
  }

  function close() {
    returnFocus.current = view.wine.id;
    if (view.origin && history.state?.fromCellar) {
      history.back();
    } else {
      history.pushState(null, '', '/');
      setView({ state: 'cellar' });
    }
  }

  return <>
    {cellarVisible && <>
    <main className={`cellar ${selected ? 'is-dimmed' : ''}`} inert={selected}>
      <section className="cellar-landing" aria-label={collection.title}>
      <header className="cellar-header">
        <div className="brand-mark" aria-hidden="true">✳</div>
        <h1>{collection.title}<span aria-hidden="true">.</span></h1>
        {collection.eventName && <p className="event-name">{collection.eventName}</p>}
        {collection.intro && <p className="intro">{collection.intro}</p>}
      </header>
      <div className="rack" aria-label="Unidentified wine bottles">
        {collection.wines.map((wine, i) => <button className={`slot ${selected && view.wine.id === wine.id ? 'is-empty' : ''}`} key={wine.id} ref={element => { if (element) slots.current.set(wine.id, element); else slots.current.delete(wine.id); }} aria-label={`Pull out bottle ${['one', 'two', 'three', 'four', 'five', 'six'][i] || i + 1}`} onClick={() => open(wine)}>
          <span className="recess" /><span className="resting-bottle"><Bottle wine={wine} /></span>
        </button>)}
      </div>
      </section>
    </main>
    <footer className="cellar-footer"><p className="footer-wordmark">monthly wines</p></footer>
    </>}
    {view.state === 'not-found' && <main className="cellar cellar-landing"><h1>Wine not found.</h1><p><a href="/">Back to the cellar</a></p></main>}
    {selected && <WineView key={view.wine.id} wine={view.wine} origin={view.origin} onClose={close} reducedMotion={reducedMotion} />}
  </>;
}
