import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Bottle from './Bottle';
import BottleStudio from './BottleStudio';
import Cellar from './Cellar';
import ViewerDebug from './ViewerDebug';
import { BOTTLE_TRANSITION } from './bottle-model';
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

function useWideViewport() {
  const [wide, setWide] = useState(() => matchMedia('(min-width: 900px)').matches);
  useEffect(() => {
    const media = matchMedia('(min-width: 900px)');
    const change = () => setWide(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return wide;
}

function WineView({ wine, origin, onClose, reducedMotion, infoAnimationStyle, sharedScene, orientation }) {
  const dialog = useRef(null);
  const stage = useRef(null);
  const carrier = useRef(null);
  const sceneLayer = useRef(null);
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
  const controls = () => sharedScene?.current ?? model.current;

  useLayoutEffect(() => {
    const fit = () => {
      const scale = 0.91 * Math.max(0.1, Math.min((stage.current.clientHeight - 24) / 400, (stage.current.clientWidth - 12) / 180));
      carrier.current.style.setProperty('--view-scale', scale);
      const controller = sharedScene?.current;
      if (!controller) return;
      const base = carrier.current.getBoundingClientRect();
      controller.setViewTarget({ x: base.x, y: base.y, scale });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [sharedScene]);

  useLayoutEffect(() => {
    dialog.current.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const controller = sharedScene?.current;
    if (!controller || !sceneLayer.current) return;
    controller.mount(sceneLayer.current);
    return () => {
      controller.cancelTransition();
      controller.mount(null);
    };
  }, [sharedScene]);

  useLayoutEffect(() => {
    if (!sharedScene?.current || (phase !== 'open' && phase !== 'info')) return;
    sharedScene.current.setMotion(phase);
  }, [phase, sharedScene]);

  useLayoutEffect(() => {
    if (!origin || (phase !== 'opening' && phase !== 'closing')) return;
    const controller = sharedScene?.current;
    if (sharedScene) {
      if (!controller) return;
      if (phase === 'closing') {
        controller.transition('closing', onClose);
        return () => controller.cancelTransition();
      }
      const base = carrier.current.getBoundingClientRect();
      const scale = Number(carrier.current.style.getPropertyValue('--view-scale')) || 1;
      controller.setViewTarget({ x: base.x, y: base.y, scale });
      setPickupElapsedMs(0);
      const startedAt = performance.now();
      const timer = setInterval(() => setPickupElapsedMs(performance.now() - startedAt), 100);
      controller.transition('opening', elapsedMs => {
        clearInterval(timer);
        setPickupElapsedMs(elapsedMs);
        setPhase('open');
      });
      return () => {
        clearInterval(timer);
        controller.cancelTransition();
      };
    }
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
  }, [phase, origin, onClose, sharedScene]);

  const endDrag = useCallback(() => {
    controls().endRotation();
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
    const result = controls().showBack(infoAnimationStyle, elapsedMs => {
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
    const focusable = [stage.current, returnButton.current, infoButton.current].filter(control => !control.disabled && control.tabIndex >= 0);
    const index = focusable.indexOf(document.activeElement);
    event.preventDefault();
    if (!focusable.length) {
      dialog.current.focus({ preventScroll: true });
      return;
    }
    const next = index < 0 ? (event.shiftKey ? focusable.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
    focusable[next].focus();
  }

  return <div ref={dialog} className={`wine-overlay ${phase}`} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="wine-name" onKeyDown={keyDown}>
    {sharedScene && <div ref={sceneLayer} className="wine-scene-layer" aria-hidden="true" />}
    {origin && phase !== 'closing' && <output className="pickup-debug" aria-label="Pickup elapsed time" aria-live="off">PICKUP {pickupElapsedMs.toFixed(0)} ms{phase !== 'opening' && ' · FINAL'}</output>}
    {wine === defaultWine && <ViewerDebug phase={phase} infoResult={infoResult} />}
    <div className="wine-sheet">
      <div ref={stage} className="bottle-stage" role="group" tabIndex={canRotate ? 0 : -1} aria-busy={!canRotate} aria-label={canRotate ? 'Rotate bottle freely. Drag in any direction, use arrow keys, or press Home to reset.' : phase === 'info' ? 'Turning bottle to the back label. Rotation will be available when finished.' : 'Moving bottle. Rotation will be available when finished.'} aria-roledescription="3D model"
        onKeyDown={event => {
          if (!canRotate) return;
          if (event.key === 'Home') {
            event.preventDefault();
            controls().resetRotation();
            return;
          }
          const direction = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
          if (!direction) return;
          event.preventDefault();
          controls().rotateBy(...direction);
        }}
        onPointerDown={event => {
          if (!canRotate || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
          controls().beginRotation(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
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
          controls().rotateTo(event.clientX, event.clientY);
        }}
        onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
        {!sharedScene && <div className="bottle-shadow" />}
        <div ref={carrier} className="bottle-carrier">
          {!sharedScene && <Bottle ref={model} wine={wine} revealed reducedMotion={reducedMotion} motion={phase} orientation={orientation} />}
        </div>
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
  const [shelfViews, setShelfViews] = useState({ wood: 'head-on', clay: 'tilted' });
  const [bottleOrientation, setBottleOrientation] = useState('base');
  const settingsDialog = useRef(null);
  const rack = useRef(null);
  const scene = useRef(null);
  const slots = useRef(new Map());
  const returnFocus = useRef(null);
  const reducedMotion = useReducedMotion();
  const wideViewport = useWideViewport();
  const selected = view.state === 'wine';
  const studio = selected && view.wine === defaultWine && wideViewport;
  const cellarVisible = view.state === 'cellar' || Boolean(view.origin);
  // Wood and clay are both real geometry in the shared scene; arches keep the legacy CSS rack.
  const sceneStyle = cellarStyle === 'wood' || cellarStyle === 'clay';
  const shelfView = shelfViews[cellarStyle];

  useEffect(() => {
    const navigate = () => {
      if (view.state === 'wine') returnFocus.current = view.wine.id;
      setView(routeFromLocation());
    };
    window.addEventListener('popstate', navigate);
    return () => window.removeEventListener('popstate', navigate);
  }, [view]);

  useLayoutEffect(() => {
    if (!selected || studio) return;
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
  }, [selected, studio]);

  useLayoutEffect(() => {
    if (cellarStyle !== 'arches') return;
    const observer = new ResizeObserver(entries => {
      for (const { target, contentRect } of entries) {
        const scale = Math.max(0.1, Math.min(0.78, (contentRect.width - 16) / 112, (contentRect.height - 16) / 112));
        target.style.setProperty('--slot-scale', scale);
      }
    });
    slots.current.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [cellarVisible, cellarStyle]);

  useLayoutEffect(() => {
    if (view.state !== 'cellar' || !returnFocus.current) return;
    slots.current.get(returnFocus.current)?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [view.state]);

  function open(wine) {
    if (selected) return;
    const button = slots.current.get(wine.id);
    const origin = sceneStyle
      ? { ...scene.current.origin(wine.id), button }
      : bottleOrigin(button);
    history.pushState(null, '', winePath(wine));
    setView({ state: 'wine', wine, origin });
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

  const sharedScene = sceneStyle && view.origin ? scene : null;

  return <>
    {cellarVisible && <>
      <main className={`cellar ${selected ? 'is-dimmed' : ''}`} data-cellar-style={cellarStyle} inert={selected}>
        <section className="cellar-landing" aria-label={collection.title}>
          <header className="cellar-header">
            <div className="brand-mark" aria-hidden="true">✳</div>
            <h1>{collection.title}<span aria-hidden="true">.</span></h1>
            {collection.eventName && <p className="event-name">{collection.eventName}</p>}
            {collection.intro && <p className="intro">{collection.intro}</p>}
          </header>
          <div ref={rack} className="rack" data-cellar-style={cellarStyle} aria-label="Unidentified wine bottles">
            {collection.wines.map((wine, i) => <button
              className={`slot ${selected && view.wine.id === wine.id ? 'is-empty' : ''}`}
              key={wine.id}
              ref={element => { if (element) slots.current.set(wine.id, element); else slots.current.delete(wine.id); }}
              aria-label={`Pull out bottle ${['one', 'two', 'three', 'four', 'five', 'six'][i] || i + 1}`}
              onClick={() => open(wine)}>
              {cellarStyle === 'arches' && <><span className="recess" /><span className="resting-bottle"><Bottle wine={wine} orientation={bottleOrientation} /></span></>}
            </button>)}
          </div>
        </section>
      </main>
      <footer className="cellar-footer" inert={selected}>
        <div className="cellar-footer-sections">
          <section className="footer-section">
            <h2 className="footer-heading"><a href={DEFAULT_WINE_PATH}>Bottle workbench</a></h2>
          </section>
          <section className="footer-section">
            <h2 className="footer-heading"><button type="button" onClick={() => settingsDialog.current.showModal()}>Settings</button></h2>
          </section>
        </div>
        <p className="footer-wordmark">monthly wines</p>
      </footer>
      <dialog ref={settingsDialog} className="cellar-settings-panel" aria-labelledby="settings-title">
        <button className="cellar-settings-close" aria-label="Close settings" onClick={() => settingsDialog.current.close()}>×</button>
        <h2 id="settings-title">Settings</h2>
        <label htmlFor="cellar-style">Cellar style</label>
        <select id="cellar-style" value={cellarStyle} onChange={event => setCellarStyle(event.target.value)}>
          <option value="wood">Wooden cubbies</option>
          <option value="clay">Terracotta honeycomb</option>
          <option value="arches">Original arches</option>
        </select>
        {sceneStyle && <>
          <label htmlFor="shelf-view">Shelf view</label>
          <select id="shelf-view" value={shelfView} onChange={event => setShelfViews(views => ({ ...views, [cellarStyle]: event.target.value }))}>
            <option value="head-on">Head-on</option>
            <option value="tilted">Tilted</option>
          </select>
        </>}
        <label htmlFor="bottle-orientation">Bottle orientation</label>
        <select id="bottle-orientation" value={bottleOrientation} onChange={event => setBottleOrientation(event.target.value)}>
          <option value="base">Base facing out (default)</option>
          <option value="neck">Neck facing out</option>
        </select>
        <label htmlFor="info-animation-style">Info animation style</label>
        <select id="info-animation-style" value={infoAnimationStyle} onChange={event => setInfoAnimationStyle(event.target.value)}>
          <option value="shortest">Shortest path (angular speed)</option>
          <option value="axis-steps">Three-axis (200 ms × 3)</option>
        </select>
      </dialog>
    </>}
    {cellarVisible && sceneStyle && <Cellar
      ref={scene}
      wines={collection.wines}
      rack={rack}
      slots={slots}
      selectedWine={selected && view.origin ? view.wine : null}
      reducedMotion={reducedMotion}
      orientation={bottleOrientation}
      style={cellarStyle}
      shelfView={shelfView}
    />}
    {view.state === 'not-found' && <main className="cellar cellar-landing"><h1>Wine not found.</h1><p><a href="/">Back to the cellar</a></p></main>}
    {studio && <BottleStudio wine={view.wine} onClose={close} reducedMotion={reducedMotion} infoAnimationStyle={infoAnimationStyle} orientation={bottleOrientation} />}
    {selected && !studio && <WineView key={view.wine.id} wine={view.wine} origin={view.origin} onClose={close} reducedMotion={reducedMotion} infoAnimationStyle={infoAnimationStyle} sharedScene={sharedScene} orientation={bottleOrientation} />}
  </>;
}
