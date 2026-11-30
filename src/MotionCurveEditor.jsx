import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_BOTTLE_SETTINGS, MOTION_PHASES } from './bottle-settings';
import './motion-curve-editor.css';

const VIEW_BOX = 220;
const PLOT = { x: 30, y: 10, width: 180, height: 180 };
const GRID_STEPS = [0, 0.25, 0.5, 0.75, 1];
const FIELD_LABELS = ['P1 time', 'P1 progress', 'P2 time', 'P2 progress'];

function clamp01(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
}

function formatValue(value) {
  return String(Math.round(value * 1000) / 1000);
}

function screenPoint(curve, controlIndex) {
  return {
    x: PLOT.x + curve[controlIndex * 2] * PLOT.width,
    y: PLOT.y + (1 - curve[controlIndex * 2 + 1]) * PLOT.height,
  };
}

export default function MotionCurveEditor({ curves, onChange, disabled = false }) {
  const [phase, setPhase] = useState(MOTION_PHASES[0].id);
  const [activeHandle, setActiveHandle] = useState(null);
  const [drafts, setDrafts] = useState({});
  const dragRef = useRef(null);
  const svgRef = useRef(null);

  const activePhase = MOTION_PHASES.find(item => item.id === phase);
  const activeCurve = curves[phase];
  const curveRef = useRef(activeCurve);
  // Keep drags lossless when several pointer moves arrive before the parent re-renders.
  curveRef.current = activeCurve;

  const emitCurve = useCallback(nextCurve => {
    if (disabled) return;
    curveRef.current = nextCurve;
    onChange({ ...curves, [phase]: nextCurve });
  }, [curves, disabled, onChange, phase]);

  const updateComponent = useCallback((componentIndex, value) => {
    if (disabled) return;
    const next = [...curveRef.current];
    next[componentIndex] = clamp01(value);
    emitCurve(next);
  }, [disabled, emitCurve]);

  const pointFromPointer = useCallback(event => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_BOX;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_BOX;
    return [
      clamp01((x - PLOT.x) / PLOT.width),
      clamp01(1 - (y - PLOT.y) / PLOT.height),
    ];
  }, []);

  const stopPointerDrag = useCallback(event => {
    const drag = dragRef.current;
    if (!drag) return;
    if (event && event.pointerId !== undefined && drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.target.hasPointerCapture(drag.pointerId)) {
      drag.target.releasePointerCapture(drag.pointerId);
    }
    setActiveHandle(null);
  }, []);

  useEffect(() => {
    if (!disabled) return;
    stopPointerDrag();
    setDrafts({});
  }, [disabled, stopPointerDrag]);

  useEffect(() => {
    const release = () => stopPointerDrag();
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [stopPointerDrag]);

  const handlePointerDown = useCallback((event, controlIndex) => {
    if (disabled) return;
    if (event.isPrimary === false) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      controlIndex,
      pointerId: event.pointerId,
      target: event.currentTarget,
    };
    setActiveHandle(controlIndex);
  }, [disabled]);

  const handlePointerMove = useCallback(event => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = pointFromPointer(event);
    if (!point) return;
    event.preventDefault();
    const next = [...curveRef.current];
    next[drag.controlIndex * 2] = point[0];
    next[drag.controlIndex * 2 + 1] = point[1];
    emitCurve(next);
  }, [emitCurve, pointFromPointer]);

  const handleKeyDown = useCallback((event, controlIndex) => {
    if (disabled) return;
    const step = event.shiftKey ? 0.1 : 0.01;
    let axis = null;
    let delta = 0;
    if (event.key === 'ArrowLeft') {
      axis = 0;
      delta = -step;
    } else if (event.key === 'ArrowRight') {
      axis = 0;
      delta = step;
    } else if (event.key === 'ArrowUp') {
      axis = 1;
      delta = step;
    } else if (event.key === 'ArrowDown') {
      axis = 1;
      delta = -step;
    }
    if (axis === null) return;
    event.preventDefault();
    const componentIndex = controlIndex * 2 + axis;
    updateComponent(componentIndex, curveRef.current[componentIndex] + delta);
  }, [disabled, updateComponent]);

  const selectPhase = useCallback(nextPhase => {
    if (disabled || nextPhase === phase) return;
    stopPointerDrag();
    setDrafts({});
    setPhase(nextPhase);
  }, [disabled, phase, stopPointerDrag]);

  const changeField = useCallback((componentIndex, rawValue) => {
    if (disabled) return;
    setDrafts(current => ({ ...current, [componentIndex]: rawValue }));
    if (rawValue.trim() === '') return;
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return;
    updateComponent(componentIndex, number);
  }, [disabled, updateComponent]);

  const clearDraft = useCallback(componentIndex => {
    setDrafts(current => {
      if (!(componentIndex in current)) return current;
      const next = { ...current };
      delete next[componentIndex];
      return next;
    });
  }, []);

  const resetPhase = useCallback(() => {
    if (disabled) return;
    setDrafts({});
    emitCurve([...DEFAULT_BOTTLE_SETTINGS.motion.curves[phase]]);
  }, [disabled, emitCurve, phase]);

  const p0 = { x: PLOT.x, y: PLOT.y + PLOT.height };
  const p3 = { x: PLOT.x + PLOT.width, y: PLOT.y };
  const p1 = screenPoint(activeCurve, 0);
  const p2 = screenPoint(activeCurve, 1);
  const curvePath = `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`;
  const curveText = `cubic-bezier(${activeCurve.map(formatValue).join(', ')})`;
  const phaseLabel = activePhase.label;
  const graphLabel = `${phaseLabel} pickup timing curve, ${curveText}. Drag the two control handles, use arrow keys on a focused handle, or edit the four number fields.`;

  return <div
    className="motion-curve-editor"
    data-disabled={disabled ? 'true' : 'false'}
    data-phase={phase}
  >
    <div className="motion-curve-editor__header">
      <h4 className="motion-curve-editor__title">Timing curves</h4>
      <button
        type="button"
        className="motion-curve-editor__reset"
        onClick={resetPhase}
        disabled={disabled}
      >Reset phase</button>
    </div>

    <div className="motion-curve-editor__phases" role="group" aria-label="Motion phase">
      {MOTION_PHASES.map(item => <button
        key={item.id}
        type="button"
        className="motion-curve-editor__phase"
        aria-pressed={item.id === phase}
        disabled={disabled}
        onClick={() => selectPhase(item.id)}
      >{item.label}</button>)}
    </div>

    <div className="motion-curve-editor__graph">
      <svg
        ref={svgRef}
        className="motion-curve-editor__svg"
        viewBox={`0 0 ${VIEW_BOX} ${VIEW_BOX}`}
        role="group"
        aria-label={graphLabel}
      >
        {GRID_STEPS.map(step => <g key={`grid-${step}`} aria-hidden="true">
          <line
            className="motion-curve-editor__grid"
            x1={PLOT.x + step * PLOT.width}
            y1={PLOT.y}
            x2={PLOT.x + step * PLOT.width}
            y2={PLOT.y + PLOT.height}
          />
          <line
            className="motion-curve-editor__grid"
            x1={PLOT.x}
            y1={PLOT.y + (1 - step) * PLOT.height}
            x2={PLOT.x + PLOT.width}
            y2={PLOT.y + (1 - step) * PLOT.height}
          />
        </g>)}

        <line
          className="motion-curve-editor__diagonal"
          x1={p0.x}
          y1={p0.y}
          x2={p3.x}
          y2={p3.y}
          aria-hidden="true"
        />

        <path className="motion-curve-editor__curve" d={curvePath} aria-hidden="true" />
        <line
          className="motion-curve-editor__control-line"
          x1={p0.x}
          y1={p0.y}
          x2={p1.x}
          y2={p1.y}
          aria-hidden="true"
        />
        <line
          className="motion-curve-editor__control-line"
          x1={p3.x}
          y1={p3.y}
          x2={p2.x}
          y2={p2.y}
          aria-hidden="true"
        />

        <circle className="motion-curve-editor__endpoint" cx={p0.x} cy={p0.y} r="3" aria-hidden="true" />
        <circle className="motion-curve-editor__endpoint" cx={p3.x} cy={p3.y} r="3" aria-hidden="true" />

        {[0, 1].map(controlIndex => {
          const point = controlIndex === 0 ? p1 : p2;
          const time = activeCurve[controlIndex * 2];
          const progress = activeCurve[controlIndex * 2 + 1];
          return <circle
            key={`handle-${controlIndex}`}
            className="motion-curve-editor__handle"
            data-handle={controlIndex}
            data-active={activeHandle === controlIndex ? 'true' : 'false'}
            cx={point.x}
            cy={point.y}
            r="7"
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled || undefined}
            aria-label={`${phaseLabel} control point ${controlIndex + 1}, time ${formatValue(time)}, progress ${formatValue(progress)}. Drag or press arrow keys; hold Shift for larger steps.`}
            onPointerDown={event => handlePointerDown(event, controlIndex)}
            onPointerMove={handlePointerMove}
            onPointerUp={stopPointerDrag}
            onPointerCancel={stopPointerDrag}
            onLostPointerCapture={stopPointerDrag}
            onKeyDown={event => handleKeyDown(event, controlIndex)}
            onBlur={stopPointerDrag}
          />;
        })}

        <text
          className="motion-curve-editor__axis-label"
          x={PLOT.x + PLOT.width / 2}
          y={PLOT.y + PLOT.height + 24}
          textAnchor="middle"
        >Time</text>
        <text
          className="motion-curve-editor__axis-label"
          x="11"
          y={PLOT.y + PLOT.height / 2}
          textAnchor="middle"
          transform={`rotate(-90 11 ${PLOT.y + PLOT.height / 2})`}
        >Progress</text>
        <text
          className="motion-curve-editor__tick"
          x={PLOT.x}
          y={PLOT.y + PLOT.height + 10}
          textAnchor="middle"
        >0</text>
        <text
          className="motion-curve-editor__tick"
          x={PLOT.x + PLOT.width}
          y={PLOT.y + PLOT.height + 10}
          textAnchor="middle"
        >1</text>
      </svg>
    </div>

    <p className="motion-curve-editor__equation"><code>{curveText}</code></p>

    <div className="motion-curve-editor__fields">
      {FIELD_LABELS.map((label, componentIndex) => {
        const inputId = `motion-curve-${phase}-${componentIndex}`;
        return <div className="motion-curve-editor__field" key={inputId}>
          <label htmlFor={inputId}>{label}</label>
          <input
            id={inputId}
            type="number"
            inputMode="decimal"
            min="0"
            max="1"
            step="0.01"
            value={drafts[componentIndex] ?? formatValue(activeCurve[componentIndex])}
            disabled={disabled}
            onChange={event => changeField(componentIndex, event.target.value)}
            onBlur={() => clearDraft(componentIndex)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </div>;
      })}
    </div>

    <p className="motion-curve-editor__note">Return follows this curve backward, so the same shape plays in reverse for safe reinsertion.</p>
  </div>;
}
