import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import ViewerDebug from './ViewerDebug';
import { BOTTLE_DIMENSIONS } from './bottle-model';
import { createCellarScene } from './cellar-scene';
import MotionCurveEditor from './MotionCurveEditor';
import {
  BOTTLE_LIQUID_BOUNDS,
  BOTTLE_MOTION_BOUNDS,
  clampBottleSettings,
  copyBottleSettings,
} from './bottle-settings';
import './bottle-studio.css';

const TABS = [
  { id: 'default', label: 'Default' },
  { id: 'motion', label: 'Pickup' },
  { id: 'axis', label: 'Axis' },
  { id: 'liquid', label: 'Liquid' },
];

const SHADER_CONTEXT = { preserveDrawingBuffer: true };

function formatNumber(value, places = 0) {
  return Number(value).toFixed(places);
}

function formatVector(vector, places = 2) {
  if (!vector) return '—';
  return vector.map(value => Number(value).toFixed(places)).join(', ');
}

function formatAxis(axis) {
  if (!axis) return 'No drag yet';
  const named = [];
  if (axis[0]) named.push(axis[0] > 0 ? '+X' : '−X');
  if (axis[1]) named.push(axis[1] > 0 ? '+Y' : '−Y');
  if (axis[2]) named.push(axis[2] > 0 ? '+Z' : '−Z');
  return `${named.join(' ') || '0'} (${formatVector(axis, 3)})`;
}

function Slider({ id, label, value, min, max, step, format, disabled = false, onChange }) {
  return <div className="studio-control">
    <label className="studio-control-head" htmlFor={id}>
      <span>{label}</span>
      <output htmlFor={id}>{format ? format(value) : value}</output>
    </label>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={event => onChange(Number(event.target.value))}
    />
  </div>;
}

export default function BottleStudio({ wine, onClose, reducedMotion = false, infoAnimationStyle = 'shortest', orientation = 'base' }) {
  const stage = useRef(null);
  const sidebar = useRef(null);
  const canvasHost = useRef(null);
  const sourceRack = useRef(null);
  const artwork = useRef(null);
  const scene = useRef(null);
  const slots = useRef(new Map());
  const activePointer = useRef(null);
  const settingsRef = useRef(copyBottleSettings());

  const [mode, setMode] = useState('default');
  const [settings, setSettings] = useState(settingsRef.current);
  const [phase, setPhase] = useState('open');
  const [infoResult, setInfoResult] = useState(null);
  const [motionResult, setMotionResult] = useState(null);
  const [inspectData, setInspectData] = useState(null);

  const animating = phase === 'opening' || phase === 'closing' || phase === 'info';
  const canRotate = phase === 'open';
  const canReturn = phase === 'open';
  const canPickup = phase === 'parked';

  const applyViewTarget = useCallback(currentMode => {
    const controller = scene.current;
    const stageElement = stage.current;
    const sidebarElement = sidebar.current;
    if (!controller || !stageElement || !sidebarElement) return;
    const stageRect = stageElement.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return;
    const left = Math.max(stageRect.left, sidebarElement.getBoundingClientRect().right);
    const sourceReserve = currentMode === 'motion' ? 272 : 0;
    const viewerLeft = left + sourceReserve;
    const viewerWidth = Math.max(120, stageRect.right - viewerLeft);
    // Match the viewer's fit: 0.91 of the usable stage, measured against the actual 378-unit bottle.
    const scale = 0.91 * Math.min(
      Math.max(0.1, (stageRect.height - 24) / BOTTLE_DIMENSIONS.height),
      Math.max(0.1, (viewerWidth - 16) / (BOTTLE_DIMENSIONS.radius * 2)),
    );
    controller.setViewTarget({
      x: viewerLeft + viewerWidth * 0.52,
      y: stageRect.bottom - 24,
      scale,
    });
  }, []);

  useLayoutEffect(() => {
    const host = canvasHost.current;
    if (!host) return undefined;
    const controller = createCellarScene(host, {
      wines: [wine],
      rack: sourceRack.current,
      slots: slots.current,
      reducedMotion,
      orientation,
    });
    scene.current = controller;
    controller.setSettings(settingsRef.current);
    controller.setRackVisible(mode === 'motion');
    controller.setAxesVisible(mode === 'axis');
    controller.selectWine(wine, artwork.current);
    applyViewTarget(mode);
    controller.setMotion('open');
    controller.setInspectListener(setInspectData);

    return () => {
      controller.dispose();
      if (scene.current === controller) scene.current = null;
    };
  }, [wine, reducedMotion, orientation, applyViewTarget]);

  useLayoutEffect(() => {
    const fit = () => applyViewTarget(mode);
    const observer = new ResizeObserver(fit);
    if (stage.current) observer.observe(stage.current);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [mode, applyViewTarget]);

  useLayoutEffect(() => {
    settingsRef.current = settings;
    const controller = scene.current;
    if (!controller) return;
    controller.setSettings(settings);
  }, [settings]);

  useLayoutEffect(() => {
    const controller = scene.current;
    if (!controller) return;
    controller.setOrientation(orientation);
  }, [orientation]);

  useLayoutEffect(() => {
    const controller = scene.current;
    if (!controller) return;
    controller.setRackVisible(mode === 'motion');
    controller.setAxesVisible(mode === 'axis');
    applyViewTarget(mode);
  }, [mode, applyViewTarget]);

  useLayoutEffect(() => {
    if (mode === 'motion' || phase !== 'parked') return;
    const controller = scene.current;
    if (!controller) return;
    setPhase('opening');
    controller.transition('opening', elapsedMs => {
      controller.setMotion('open');
      setMotionResult({ phase: 'opening', elapsedMs });
      setPhase('open');
    });
  }, [mode, phase]);

  const endDrag = useCallback(() => {
    const controller = scene.current;
    if (controller) controller.endRotation();
    const pointer = activePointer.current;
    activePointer.current = null;
    if (pointer !== null && stage.current?.hasPointerCapture(pointer)) stage.current.releasePointerCapture(pointer);
    if (stage.current) delete stage.current.dataset.dragging;
  }, []);

  useEffect(() => {
    window.addEventListener('blur', endDrag);
    return () => window.removeEventListener('blur', endDrag);
  }, [endDrag]);

  const updateSection = useCallback((section, key, value) => {
    setSettings(previous => clampBottleSettings({
      ...previous,
      [section]: { ...previous[section], [key]: value },
    }));
  }, []);

  const updateMotionCurves = useCallback(nextCurves => {
    setSettings(previous => clampBottleSettings({
      ...previous,
      motion: { ...previous.motion, curves: nextCurves },
    }));
  }, []);

  const runInspect = useCallback(event => {
    if (mode !== 'axis') return;
    const controller = scene.current;
    const bounds = canvasHost.current?.getBoundingClientRect();
    if (!controller || !bounds) return;
    controller.inspect(event.clientX, event.clientY, bounds);
  }, [mode]);

  const showInfo = useCallback(() => {
    if (phase !== 'open') return;
    endDrag();
    const controller = scene.current;
    if (!controller) return;
    let completed = false;
    const result = controller.showBack(infoAnimationStyle, elapsedMs => {
      completed = true;
      controller.setMotion('open');
      setInfoResult({ state: 'completed', elapsedMs });
      setPhase('open');
    });
    if (result === 'started' && !completed) {
      controller.setMotion('info');
      setPhase('info');
    } else if (result === 'already-positioned') setInfoResult({ state: 'already-positioned' });
  }, [phase, endDrag, infoAnimationStyle]);

  const previewReturn = useCallback(() => {
    if (phase !== 'open') return;
    const controller = scene.current;
    if (!controller) return;
    endDrag();
    setPhase('closing');
    controller.transition('closing', elapsedMs => {
      controller.setMotion('parked');
      setMotionResult({ phase: 'closing', elapsedMs });
      setInfoResult(null);
      setPhase('parked');
    });
  }, [phase, endDrag]);

  const previewPickup = useCallback(() => {
    if (phase !== 'parked') return;
    const controller = scene.current;
    if (!controller) return;
    setPhase('opening');
    controller.transition('opening', elapsedMs => {
      controller.setMotion('open');
      setMotionResult({ phase: 'opening', elapsedMs });
      setPhase('open');
    });
  }, [phase]);

  const keyDown = useCallback(event => {
    if (!canRotate) return;
    const controller = scene.current;
    if (!controller) return;
    if (event.key === 'Home') {
      event.preventDefault();
      controller.resetRotation();
      return;
    }
    const direction = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
    if (!direction) return;
    event.preventDefault();
    controller.rotateBy(...direction);
  }, [canRotate]);

  const pointerDown = useCallback(event => {
    if (!canRotate || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const controller = scene.current;
    if (!controller) return;
    controller.beginRotation(event.clientX, event.clientY, canvasHost.current.getBoundingClientRect());
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    event.currentTarget.dataset.dragging = 'true';
    if (mode === 'axis') runInspect(event);
  }, [canRotate, mode, runInspect]);

  const pointerMove = useCallback(event => {
    if (mode === 'axis') runInspect(event);
    if (!canRotate || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
      endDrag();
      return;
    }
    const controller = scene.current;
    if (controller) controller.rotateTo(event.clientX, event.clientY);
  }, [canRotate, endDrag, mode, runInspect]);

  const pointerUp = useCallback(() => {
    endDrag();
  }, [endDrag]);

  const tabKeyDown = useCallback(event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = TABS.findIndex(tab => tab.id === mode);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? TABS.length - 1
        : (index + (event.key === 'ArrowLeft' ? -1 : 1) + TABS.length) % TABS.length;
    setMode(TABS[next].id);
    document.getElementById(`studio-tab-${TABS[next].id}`)?.focus();
  }, [mode]);

  const motion = settings.motion;
  const liquid = settings.liquid;
  const inspection = inspectData ?? { hit: false, region: null, point: null, normal: null, surfaceAxis: null, rotationAxis: null, angleDegrees: null };

  return <div className="studio" data-mode={mode}>
    <aside ref={sidebar} className="studio-sidebar" aria-label="Bottle workbench">
      <button type="button" className="studio-back" onClick={onClose}>← Return to cellar</button>
      <p className="studio-kicker">Bottle workbench</p>
      <h1 className="studio-title">{wine.name}</h1>
      <p className="studio-meta">{[wine.color, wine.region, wine.vintage].filter(Boolean).join(' · ')}</p>

      <div className="studio-tabs" role="tablist" aria-label="Workbench modes">
        {TABS.map(tab => <button
          key={tab.id}
          id={`studio-tab-${tab.id}`}
          type="button"
          role="tab"
          className="studio-tab"
          aria-selected={mode === tab.id}
          aria-controls={`studio-panel-${tab.id}`}
          tabIndex={mode === tab.id ? 0 : -1}
          disabled={animating && tab.id !== mode}
          onClick={() => setMode(tab.id)}
          onKeyDown={tabKeyDown}
        >{tab.label}</button>)}
      </div>

      <section
        id="studio-panel-default"
        className="studio-panel"
        role="tabpanel"
        aria-labelledby="studio-tab-default"
        hidden={mode !== 'default'}
      >
        <h3>The bottle as served</h3>
        <p>Live production view of {wine.name}. Liquid and motion settings are shared with every tab.</p>
        <div className="studio-actions">
          <button type="button" className="studio-button" onClick={onClose}>Return to cellar</button>
          <button type="button" className="studio-button studio-button-strong" onClick={showInfo} disabled={!canRotate}>More info</button>
        </div>
        {infoResult && <p className="studio-status" role="status">
          {infoResult.state === 'already-positioned' ? 'Back label already aligned.' : `Back label reached in ${(infoResult.elapsedMs / 1000).toFixed(2)} s.`}
        </p>}
      </section>

      <section
        id="studio-panel-motion"
        className="studio-panel"
        role="tabpanel"
        aria-labelledby="studio-tab-motion"
        hidden={mode !== 'motion'}
      >
        <h3>Pickup &amp; return</h3>
        <p>These controls change the same production transition used by the cellar. The clay source bore is rendered in the stage; Return parks the real selected bottle there and Pickup reuses it.</p>
        <div className="studio-motion-card">
          <span className="studio-kicker">Source</span>
          <span className="studio-source-note">Terracotta bore · single source slot · same model, no duplicate</span>
        </div>
        <Slider
          id="studio-motion-duration"
          label="Duration"
          value={motion.duration}
          min={BOTTLE_MOTION_BOUNDS.duration[0]}
          max={BOTTLE_MOTION_BOUNDS.duration[1]}
          step={10}
          format={value => `${value} ms`}
          onChange={value => updateSection('motion', 'duration', value)}
        />
        <Slider
          id="studio-motion-pull"
          label="Clear shelf"
          value={motion.pullEnd}
          min={BOTTLE_MOTION_BOUNDS.pullEnd[0]}
          max={BOTTLE_MOTION_BOUNDS.pullEnd[1]}
          step={0.01}
          format={value => `${formatNumber(value * 100)}%`}
          onChange={value => updateSection('motion', 'pullEnd', value)}
        />
        <Slider
          id="studio-motion-settle"
          label="Settle"
          value={motion.settleStart}
          min={BOTTLE_MOTION_BOUNDS.settleStart[0]}
          max={BOTTLE_MOTION_BOUNDS.settleStart[1]}
          step={0.01}
          format={value => `${formatNumber(value * 100)}%`}
          onChange={value => updateSection('motion', 'settleStart', value)}
        />
        <Slider
          id="studio-motion-lift"
          label="Lift"
          value={motion.lift}
          min={BOTTLE_MOTION_BOUNDS.lift[0]}
          max={BOTTLE_MOTION_BOUNDS.lift[1]}
          step={0.5}
          format={value => `${value} px`}
          onChange={value => updateSection('motion', 'lift', value)}
        />
        <MotionCurveEditor
          curves={settings.motion.curves}
          onChange={updateMotionCurves}
          disabled={animating}
        />
        <div className="studio-actions studio-motion-actions">
          <button type="button" className="studio-button" onClick={previewReturn} disabled={!canReturn}>Preview return</button>
          <button type="button" className="studio-button" onClick={previewPickup} disabled={!canPickup}>Preview pickup</button>
        </div>
        <p className="studio-status" role="status">
          Status: <strong>{phase === 'closing' ? 'Returning to source…' : phase === 'opening' ? 'Picking up…' : phase === 'parked' ? 'Parked at source' : phase === 'info' ? 'Turning to the back label…' : 'At viewer'}</strong>
          {' '}· changes apply to the next run, never mid-flight.
        </p>
      </section>

      <section
        id="studio-panel-axis"
        className="studio-panel"
        role="tabpanel"
        aria-labelledby="studio-tab-axis"
        hidden={mode !== 'axis'}
      >
        <h3>Axis inspector</h3>
        <p>Hover or drag the live bottle. Surface hits and their dominant local normal come from the real mesh raycast. Drag axis/angle only come from actual arcball rotation.</p>
        <div className="studio-axis-legend" aria-label="Stage axis legend">
          <span className="studio-axis-legend-item"><span className="studio-axis-swatch" data-axis="x" aria-hidden="true" />X</span>
          <span className="studio-axis-legend-item"><span className="studio-axis-swatch" data-axis="y" aria-hidden="true" />Y</span>
          <span className="studio-axis-legend-item"><span className="studio-axis-swatch" data-axis="z" aria-hidden="true" />Z</span>
          <span className="studio-axis-legend-item"><span className="studio-axis-swatch" data-axis="drag" aria-hidden="true" />Actual drag</span>
        </div>
        <p className="studio-axis-legend-note">The RGB triad marks the bottle&apos;s actual local X, Y, and Z; the amber arrow marks the real rotation axis of the current free drag.</p>
        <dl className="studio-readout">
          <dt>Surface</dt>
          <dd>{inspection.hit ? 'Hit' : 'Miss'}</dd>
          <dt>Region</dt>
          <dd>{inspection.region ?? '—'}</dd>
          <dt>Local point</dt>
          <dd>{formatVector(inspection.point)}</dd>
          <dt>Local normal</dt>
          <dd>{formatVector(inspection.normal)}</dd>
          <dt>Surface axis</dt>
          <dd>{inspection.surfaceAxis ? formatAxis(inspection.surfaceAxis) : '—'}</dd>
          <dt>Drag axis</dt>
          <dd>{formatAxis(inspection.rotationAxis)}</dd>
          <dt>Drag angle</dt>
          <dd>{inspection.angleDegrees == null ? '—' : `${formatNumber(inspection.angleDegrees, 1)}°`}</dd>
        </dl>
        <p className="studio-status">A face click never invents a drag axis; only a real drag updates the rotation readout. Misses keep the last rotation values.</p>
      </section>

      <section
        id="studio-panel-liquid"
        className="studio-panel"
        role="tabpanel"
        aria-labelledby="studio-tab-liquid"
        hidden={mode !== 'liquid'}
      >
        <h3>Liquid</h3>
        <p>Stylized contained liquid with a free surface under gravity. Fill, viscosity, and slosh affect the visible simulation immediately; tilt the bottle in the stage to watch it settle.</p>
        <label className="studio-switch" htmlFor="studio-liquid-enabled">
          <span>Enable liquid</span>
          <input
            id="studio-liquid-enabled"
            type="checkbox"
            checked={liquid.enabled}
            onChange={event => updateSection('liquid', 'enabled', event.target.checked)}
          />
        </label>
        <Slider
          id="studio-liquid-fill"
          label="Fill"
          value={liquid.fill}
          min={BOTTLE_LIQUID_BOUNDS.fill[0]}
          max={BOTTLE_LIQUID_BOUNDS.fill[1]}
          step={0.01}
          format={value => `${formatNumber(value * 100)}%`}
          disabled={!liquid.enabled}
          onChange={value => updateSection('liquid', 'fill', value)}
        />
        <Slider
          id="studio-liquid-viscosity"
          label="Viscosity"
          value={liquid.viscosity}
          min={BOTTLE_LIQUID_BOUNDS.viscosity[0]}
          max={BOTTLE_LIQUID_BOUNDS.viscosity[1]}
          step={0.01}
          format={value => formatNumber(value, 2)}
          disabled={!liquid.enabled}
          onChange={value => updateSection('liquid', 'viscosity', value)}
        />
        <Slider
          id="studio-liquid-slosh"
          label="Slosh"
          value={liquid.slosh}
          min={BOTTLE_LIQUID_BOUNDS.slosh[0]}
          max={BOTTLE_LIQUID_BOUNDS.slosh[1]}
          step={0.01}
          format={value => formatNumber(value, 2)}
          disabled={!liquid.enabled}
          onChange={value => updateSection('liquid', 'slosh', value)}
        />
        <p className="studio-status">Disabled liquid keeps the original opaque fill appearance.</p>
      </section>
    </aside>

    <div
      ref={stage}
      className="studio-stage"
      data-can-rotate={canRotate}
      role="group"
      tabIndex={canRotate ? 0 : -1}
      aria-busy={animating}
      aria-label={canRotate ? `Rotate ${wine.name}. Drag in any direction, use arrow keys, or press Home to reset.` : animating ? 'Bottle is moving. Rotation is available when the transition finishes.' : '3D bottle preview'}
      aria-roledescription="3D model"
      onKeyDown={keyDown}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={pointerUp}
      onLostPointerCapture={endDrag}
    >
      <div ref={canvasHost} className="studio-canvas" aria-hidden="true" />

      <div
        ref={sourceRack}
        className={`rack studio-source-rack${mode === 'motion' ? ' is-visible' : ''}`}
        data-cellar-style="clay"
        aria-hidden={mode !== 'motion'}
      >
        <button
          ref={element => {
            if (element) slots.current.set(wine.id, element);
            else slots.current.delete(wine.id);
          }}
          type="button"
          className="slot studio-source-slot"
          aria-label={phase === 'parked' ? `Pick ${wine.name} up from its source bore` : `Return ${wine.name} to its source bore`}
          tabIndex={mode === 'motion' ? 0 : -1}
          disabled={animating}
          onPointerDown={event => event.stopPropagation()}
          onClick={() => { if (phase === 'parked') previewPickup(); else previewReturn(); }}
        />
      </div>

      <div className="studio-stage-toolbar">
        <span className="studio-stage-badge">
          {phase === 'info' ? 'Back label' : phase === 'closing' ? 'Returning' : phase === 'opening' ? 'Picking up' : phase === 'parked' ? 'Source' : 'Live'}
        </span>
      </div>

      <div ref={artwork} className="studio-artwork-source" aria-hidden="true">
        <MeshGradient
          {...wine.label}
          speed={reducedMotion ? 0 : 0.12}
          webGlContextAttributes={SHADER_CONTEXT}
          minPixelRatio={1}
          maxPixelCount={48000}
          style={{ width: 200, height: 234 }}
        />
      </div>

      <div className="studio-debug-slot">
        <ViewerDebug phase={phase} infoResult={infoResult} motionResult={motionResult} />
      </div>
    </div>
  </div>;
}
