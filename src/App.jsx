import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Bottle from './Bottle';
import { BOTTLE_TRANSITION } from './bottle-scene';
import { collection, defaultWine } from './data';
import { DEFAULT_WINE_PATH, winePath } from './routes';

function routeFromLocation() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { state: 'cellar' };
  if (path === DEFAULT_WINE_PATH) return { state: 'wine', wine: defaultWine };
  const wine = collection.wines.find(record => winePath(record) === path);
  return wine ? { state: 'wine', wine } : { state: 'not-found' };
}

function bottleOrigin(button) {
  const rect = button.getBoundingClientRect();
  const base = button.querySelector('.resting-bottle');
  const scale = new DOMMatrixReadOnly(getComputedStyle(base).transform).a;
  return { button, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, scale };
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

function WineView({ wine, origin, onClose, reducedMotion, infoAnimationStyle }) {
  const dialog = useRef(null);
  const stage = useRef(null);
  const carrier = useRef(null);
  const returnButton = useRef(null);
  const infoButton = useRef(null);
  const activePointer = useRef(null);
  const model = useRef(null);
  // cellar -> opening -> open; open --aligned--> open, open --different--> info --finish--> open.
  // open/info -> closing -> cellar. Only open permits rotation, including the guarded aligned no-op.
  const [phase, setPhase] = useState(origin ? 'opening' : 'open');
  const [infoResult, setInfoResult] = useState(null);
  const [pickupElapsedMs, setPickupElapsedMs] = useState(0);
  const canRotate = phase === 'open';
  const canReturn = canRotate || phase === 'info';

  useLayoutEffect(() => {
    const fit = () => {
      const scale = 0.91 * Math.max(0.1, Math.min((stage.current.clientHeight - 24) / 400, (stage.current.clientWidth - 12) / 180));
      carrier.current.style.setProperty('--view-scale', scale);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    dialog.current.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (!origin || (phase !== 'opening' && phase !== 'closing')) return;
    const returning = phase === 'closing';
    let timer;
    const target = returning ? bottleOrigin(origin.button) : origin;
    const rect = carrier.current.getBoundingClientRect();
    const dx = target.x - rect.x;
    const dy = target.y - rect.y;
    const scale = carrier.current.style.getPropertyValue('--view-scale');
    const parked = `translate3d(${dx}px, ${dy}px, 0) scale(${target.scale})`;
    const upright = `translate3d(0, 0, 0) scale(${scale})`;
    const pickupPull = `translate3d(${dx}px, ${dy - 18}px, 0) scale(${target.scale * 1.08})`;
    const settled = `translate3d(0, -5px, 0) scale(${Number(scale) * 1.015})`;
    const frames = [
      { transform: parked, easing: 'cubic-bezier(.22,.7,.2,1)' },
      { transform: pickupPull, offset: BOTTLE_TRANSITION.pullEnd, easing: 'cubic-bezier(.45,.05,.3,1)' },
      { transform: settled, offset: BOTTLE_TRANSITION.settleStart, easing: 'cubic-bezier(.2,.7,.2,1)' },
      { transform: upright },
    ];
    const startedAt = performance.now();
    const animation = carrier.current.animate(frames, {
      duration: BOTTLE_TRANSITION.openingDuration,
      direction: returning ? 'reverse' : 'normal',
      easing: 'linear',
      fill: 'both',
    });
    if (!returning) {
      setPickupElapsedMs(0);
      timer = setInterval(() => setPickupElapsedMs(performance.now() - startedAt), 100);
    }
    animation.onfinish = () => {
      clearInterval(timer);
      if (returning) {
        onClose();
      } else {
        setPickupElapsedMs(performance.now() - startedAt);
        setPhase('open');
      }
    };
    return () => {
      clearInterval(timer);
      animation.onfinish = null;
      animation.cancel();
    };
  }, [phase, origin, onClose]);

  const endDrag = useCallback(() => {
    model.current.endRotation();
    const pointer = activePointer.current;
    activePointer.current = null;
    if (pointer !== null && stage.current.hasPointerCapture(pointer)) stage.current.releasePointerCapture(pointer);
    stage.current.removeAttribute('data-dragging');
  }, []);

  useEffect(() => {
    window.addEventListener('blur', endDrag);
    return () => window.removeEventListener('blur', endDrag);
  }, [endDrag]);

  function close() {
    if (!canReturn) return;
    endDrag();
    if (!origin) { onClose(); return; }
    setPhase('closing');
  }

  function showInfo() {
    if (!canRotate) return;
    endDrag();
    const result = model.current.showBack(infoAnimationStyle, elapsedMs => {
      setInfoResult({ state: 'completed', elapsedMs });
      setPhase('open');
    });
    if (result === 'started') setPhase('info');
    else if (result === 'already-positioned') setInfoResult({ state: 'already-positioned' });
  }

  function keyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [stage.current, returnButton.current, infoButton.current].filter(control => !control.disabled && control.tabIndex >= 0);
    const index = controls.indexOf(document.activeElement);
    event.preventDefault();
    if (!controls.length) {
      dialog.current.focus({ preventScroll: true });
      return;
    }
    const next = index < 0 ? (event.shiftKey ? controls.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
    controls[next].focus();
  }

  return <div ref={dialog} className={`wine-overlay ${phase}`} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="wine-name" onKeyDown={keyDown}>
    {origin && phase !== 'closing' && <output className="pickup-debug" aria-label="Pickup elapsed time" aria-live="off">PICKUP {pickupElapsedMs.toFixed(0)} ms{phase !== 'opening' && ' · FINAL'}</output>}
    <div className="wine-sheet">
      <div ref={stage} className="bottle-stage" role="group" tabIndex={canRotate ? 0 : -1} aria-busy={!canRotate} aria-label={canRotate ? 'Rotate bottle freely. Drag in any direction, use arrow keys, or press Home to reset.' : phase === 'info' ? 'Turning bottle to the back label. Rotation will be available when finished.' : 'Moving bottle. Rotation will be available when finished.'} aria-roledescription="3D model"
        onKeyDown={event => {
          if (!canRotate) return;
          if (event.key === 'Home') {
            event.preventDefault();
            model.current.resetRotation();
            return;
          }
          const direction = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
          if (!direction) return;
          event.preventDefault();
          model.current.rotateBy(...direction);
        }}
        onPointerDown={event => {
          if (!canRotate || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
          model.current.beginRotation(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
          event.currentTarget.setPointerCapture(event.pointerId);
          activePointer.current = event.pointerId;
          event.currentTarget.dataset.dragging = 'true';
        }}
        onPointerMove={event => {
          if (!canRotate || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
            event.currentTarget.releasePointerCapture(event.pointerId);
            endDrag();
            return;
          }
          model.current.rotateTo(event.clientX, event.clientY);
        }}
        onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
        <div className="bottle-shadow" />
        <div ref={carrier} className="bottle-carrier"><Bottle ref={model} wine={wine} revealed reducedMotion={reducedMotion} motion={phase} /></div>
      </div>
      <section className="wine-details">
        <h2 id="wine-name">{wine.name}</h2>
        <p className="wine-meta">{[wine.color, wine.region, wine.vintage].filter(Boolean).join(' · ')}</p>
        <div className="wine-actions">
          <button ref={returnButton} className="wine-action wine-action-return" disabled={!canReturn} onClick={close}>Return to cellar</button>
          <button ref={infoButton} className="wine-action wine-action-info" disabled={!canRotate} onClick={showInfo}>
            <span>More info</span>
            {(phase === 'info' || infoResult !== null) && <span className="wine-action-timing">{phase === 'info' ? 'Animating…' : infoResult.state === 'already-positioned' ? 'Already in position' : `${(infoResult.elapsedMs / 1000).toFixed(2)} s`}</span>}
          </button>
        </div>
      </section>
    </div>
  </div>;
}

export default function App() {
  const [view, setView] = useState(routeFromLocation);
  const [infoAnimationStyle, setInfoAnimationStyle] = useState('shortest');
  const [cellarStyle, setCellarStyle] = useState('wood');
  const settingsDialog = useRef(null);
  const slots = useRef(new Map());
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
    const scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, scrollY);
    };
  }, [selected]);

  useLayoutEffect(() => {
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
    if (view.state !== 'cellar' || !returnFocus.current) return;
    slots.current.get(returnFocus.current)?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [view.state]);

  function open(wine) {
    if (selected) return;
    const button = slots.current.get(wine.id);
    history.pushState(null, '', winePath(wine));
    setView({ state: 'wine', wine, origin: bottleOrigin(button) });
  }

  function close() {
    returnFocus.current = view.wine.id;
    if (view.origin) {
      history.back();
      return;
    }
    history.pushState(null, '', '/');
    setView({ state: 'cellar' });
  }

  return <>
    {cellarVisible && <>
      <main className={`cellar ${selected ? 'is-dimmed' : ''}`} inert={selected}>
        <section className="cellar-landing" aria-label={collection.title}>
          <header className="cellar-header">
            <div className="brand-mark" aria-hidden="true">✳</div>
            <h1>{collection.title}<span aria-hidden="true">.</span></h1>
            <button className="cellar-settings-trigger" onClick={() => settingsDialog.current.showModal()}>Settings</button>
            {collection.eventName && <p className="event-name">{collection.eventName}</p>}
            {collection.intro && <p className="intro">{collection.intro}</p>}
          </header>
          <div className="rack" data-cellar-style={cellarStyle} aria-label="Unidentified wine bottles">
            {collection.wines.map((wine, i) => <button
              className={`slot ${selected && view.wine.id === wine.id ? 'is-empty' : ''}`}
              key={wine.id}
              ref={element => { if (element) slots.current.set(wine.id, element); else slots.current.delete(wine.id); }}
              aria-label={`Pull out bottle ${['one', 'two', 'three', 'four', 'five', 'six'][i] || i + 1}`}
              onClick={() => open(wine)}>
              <span className="recess" /><span className="resting-bottle"><Bottle wine={wine} /></span>
            </button>)}
          </div>
        </section>
      </main>
      <footer className="cellar-footer"><p className="footer-wordmark">monthly wines</p></footer>
      <dialog ref={settingsDialog} className="cellar-settings-panel" aria-labelledby="settings-title">
        <button className="cellar-settings-close" aria-label="Close settings" onClick={() => settingsDialog.current.close()}>×</button>
        <h2 id="settings-title">Settings</h2>
        <label htmlFor="cellar-style">Cellar style</label>
        <select id="cellar-style" value={cellarStyle} onChange={event => setCellarStyle(event.target.value)}>
          <option value="wood">Wooden cubbies</option>
          <option value="clay">Terracotta hexagons</option>
          <option value="arches">Original arches</option>
        </select>
        <label htmlFor="info-animation-style">Info animation style</label>
        <select id="info-animation-style" value={infoAnimationStyle} onChange={event => setInfoAnimationStyle(event.target.value)}>
          <option value="shortest">Shortest path (angular speed)</option>
          <option value="axis-steps">Three-axis (200 ms × 3)</option>
        </select>
      </dialog>
    </>}
    {view.state === 'not-found' && <main className="cellar cellar-landing"><h1>Wine not found.</h1><p><a href="/">Back to the cellar</a></p></main>}
    {selected && <WineView key={view.wine.id} wine={view.wine} origin={view.origin} onClose={close} reducedMotion={reducedMotion} infoAnimationStyle={infoAnimationStyle} />}
  </>;
}
