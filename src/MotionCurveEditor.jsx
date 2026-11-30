import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BOTTLE_MOTION_BOUNDS,
  DEFAULT_BOTTLE_SETTINGS,
  MOTION_PHASES,
  MOTION_PRESETS,
  getMotionTiming,
} from './bottle-settings';
import './motion-curve-editor.css';

const GRAPH_MIN_WIDTH = 320;
const GRAPH_HEIGHT_RATIO = 0.5;
const PLOT = { left: 62, right: 16, top: 56, bottom: 64 };
const HEADER_BAND = { y: 10, height: 22 };
const BOUNDARY_PAIRS = MOTION_PHASES.slice(0, -1).map((phase, leftIndex) => ({
  leftIndex,
  rightIndex: leftIndex + 1,
}));
const LIFT_DRAFT_KEY = 'motion:lift';
const CURVE_FIELDS = [
  { label: 'P1 x', description: 'first control point time' },
  { label: 'P1 y', description: 'first control point progress' },
  { label: 'P2 x', description: 'second control point time' },
  { label: 'P2 y', description: 'second control point progress' },
];

function clamp01(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
}

function roundCurve(value) {
  return Math.round(clamp01(value) * 1000) / 1000;
}

function clampDuration(value) {
  const [min, max] = BOTTLE_MOTION_BOUNDS.stepDuration;
  return Math.min(max, Math.max(min, Math.round(Number(value))));
}

function formatValue(value) {
  return String(Math.round(value * 1000) / 1000);
}

function formatMs(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function cloneSteps(steps) {
  return Object.fromEntries(MOTION_PHASES.map(({ id }) => {
    const step = steps[id];
    return [id, { duration: step.duration, curve: [...step.curve] }];
  }));
}

function presetTotal(steps) {
  return MOTION_PHASES.reduce((total, { id }) => total + Number(steps[id].duration), 0);
}

function sumDurations(steps, startIndex = 0, endIndex = MOTION_PHASES.length) {
  let total = 0;
  for (let index = startIndex; index < endIndex; index += 1) {
    total += Number(steps[MOTION_PHASES[index].id].duration);
  }
  return total;
}

function stepsMatch(left, right) {
  return MOTION_PHASES.every(({ id }) => (
    left[id].duration === right[id].duration
    && left[id].curve.every((value, index) => value === right[id].curve[index])
  ));
}

export default function MotionCurveEditor({ motion, onChange, disabled = false }) {
  const [selectedPhase, setSelectedPhase] = useState(MOTION_PHASES[0].id);
  const [activeHandle, setActiveHandle] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [graphWidth, setGraphWidth] = useState(720);
  const dragRef = useRef(null);
  const svgRef = useRef(null);
  const graphRef = useRef(null);
  const motionRef = useRef(motion);
  // Pointer moves can outpace React renders; always build from the last emitted motion.
  motionRef.current = motion;

  useLayoutEffect(() => {
    const node = graphRef.current;
    if (!node) return undefined;
    const measure = () => {
      const width = node.clientWidth;
      if (width > 0) setGraphWidth(width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    const viewWidth = Math.max(GRAPH_MIN_WIDTH, graphWidth);
    const viewHeight = viewWidth * GRAPH_HEIGHT_RATIO;
    const plotWidth = viewWidth - PLOT.left - PLOT.right;
    const plotHeight = viewHeight - PLOT.top - PLOT.bottom;
    const plotBottom = PLOT.top + plotHeight;
    const bandHeight = plotHeight / MOTION_PHASES.length;
    const timing = getMotionTiming(motion);
    const total = timing.duration;
    const starts = [0, timing.liftEnd, timing.pullEnd, timing.settleStart];
    const ends = [timing.liftEnd, timing.pullEnd, timing.settleStart, 1];
    const sections = MOTION_PHASES.map((phase, index) => {
      const step = motion.steps[phase.id];
      const curve = timing.curves[phase.id];
      const startX = PLOT.left + starts[index] * plotWidth;
      const width = Math.max(0, (ends[index] - starts[index]) * plotWidth);
      const bandBottom = plotBottom - index * bandHeight;
      const bandTop = bandBottom - bandHeight;
      return {
        id: phase.id,
        label: phase.label,
        duration: step.duration,
        curve,
        startX,
        endX: startX + width,
        width,
        bandTop,
        bandBottom,
        handleOne: {
          x: startX + curve[0] * width,
          y: bandBottom - curve[1] * bandHeight,
        },
        handleTwo: {
          x: startX + curve[2] * width,
          y: bandBottom - curve[3] * bandHeight,
        },
      };
    });
    const boundaries = [0, timing.liftEnd, timing.pullEnd, timing.settleStart, 1];
    const durations = MOTION_PHASES.map(({ id }) => Number(motion.steps[id].duration));
    const cumulative = [0];
    durations.forEach(duration => {
      cumulative.push(cumulative[cumulative.length - 1] + duration);
    });
    const boundaryHandles = BOUNDARY_PAIRS.map(({ leftIndex, rightIndex }) => {
      const time = cumulative[leftIndex + 1];
      const leftDuration = durations[leftIndex];
      const rightDuration = durations[rightIndex];
      return {
        key: `${MOTION_PHASES[leftIndex].id}:${MOTION_PHASES[rightIndex].id}`,
        leftIndex,
        rightIndex,
        leftLabel: MOTION_PHASES[leftIndex].label,
        rightLabel: MOTION_PHASES[rightIndex].label,
        time,
        x: PLOT.left + (time / total) * plotWidth,
        leftDuration,
        rightDuration,
        pairTotal: leftDuration + rightDuration,
        prefix: cumulative[leftIndex],
      };
    });
    return {
      timing,
      total,
      sections,
      boundaries,
      boundaryHandles,
      view: { width: viewWidth, height: viewHeight },
      plotWidth,
      plotHeight,
      plotBottom,
      bandHeight,
    };
  }, [motion, graphWidth]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const activePreset = useMemo(
    () => MOTION_PRESETS.find(preset => stepsMatch(motion.steps, preset.steps))?.id ?? null,
    [motion.steps],
  );

  const setDraft = useCallback((key, value) => {
    setDrafts(current => ({ ...current, [key]: value }));
  }, []);

  const clearDraft = useCallback(key => {
    setDrafts(current => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);

  const emitMotion = useCallback(nextMotion => {
    if (disabled) return;
    const next = { ...motionRef.current, ...nextMotion };
    motionRef.current = next;
    onChange(next);
  }, [disabled, onChange]);

  const emitSteps = useCallback(nextSteps => {
    emitMotion({ steps: nextSteps });
  }, [emitMotion]);

  const setCurveValues = useCallback((phaseId, updates) => {
    if (disabled) return;
    const steps = cloneSteps(motionRef.current.steps);
    const curve = [...steps[phaseId].curve];
    updates.forEach(([componentIndex, value]) => {
      curve[componentIndex] = roundCurve(value);
    });
    steps[phaseId] = { ...steps[phaseId], curve };
    emitSteps(steps);
  }, [disabled, emitSteps]);

  const setStepDuration = useCallback((phaseId, rawValue) => {
    if (disabled) return;
    const steps = cloneSteps(motionRef.current.steps);
    steps[phaseId] = { ...steps[phaseId], duration: clampDuration(rawValue) };
    emitSteps(steps);
  }, [disabled, emitSteps]);

  const setBoundaryDurations = useCallback((leftIndex, rightIndex, requestedLeft) => {
    if (disabled || !Number.isFinite(requestedLeft)) return;
    const steps = cloneSteps(motionRef.current.steps);
    const leftId = MOTION_PHASES[leftIndex].id;
    const rightId = MOTION_PHASES[rightIndex].id;
    const currentLeft = Number(steps[leftId].duration);
    const pairTotal = currentLeft + Number(steps[rightId].duration);
    const [min, max] = BOTTLE_MOTION_BOUNDS.stepDuration;
    const lower = Math.max(min, pairTotal - max);
    const upper = Math.min(max, pairTotal - min);
    let left = Math.min(upper, Math.max(lower, requestedLeft));
    if (Number.isInteger(pairTotal)) left = Math.round(left);
    if (left === currentLeft) return;
    steps[leftId] = { ...steps[leftId], duration: left };
    steps[rightId] = { ...steps[rightId], duration: pairTotal - left };
    emitSteps(steps);
  }, [disabled, emitSteps]);

  const changeLiftField = useCallback(rawValue => {
    if (disabled) return;
    const key = LIFT_DRAFT_KEY;
    setDraft(key, rawValue);
    if (rawValue.trim() === '') return;
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return;
    const [min, max] = BOTTLE_MOTION_BOUNDS.lift;
    const lift = Math.round(Math.min(max, Math.max(min, number)) * 100) / 100;
    if (lift !== motionRef.current.lift) emitMotion({ lift });
  }, [disabled, emitMotion, setDraft]);

  const stopPointerDrag = useCallback(event => {
    const drag = dragRef.current;
    if (!drag) return;
    if (event?.pointerId !== undefined && drag.pointerId !== event.pointerId) return;
    // Focusing a new handle blurs the previous one; that focus event must not cancel a fresh drag.
    if (event?.type === 'blur' && drag.target !== event.currentTarget) return;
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

  const pointToCurve = useCallback((event, phaseId) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const current = layoutRef.current;
    const x = ((event.clientX - rect.left) / rect.width) * current.view.width;
    const y = ((event.clientY - rect.top) / rect.height) * current.view.height;
    const section = current.sections.find(item => item.id === phaseId);
    if (!section) return null;
    return [
      clamp01((x - section.startX) / Math.max(1, section.width)),
      clamp01((section.bandBottom - y) / current.bandHeight),
    ];
  }, []);

  const pointToBoundaryLeft = useCallback((event, leftIndex) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const current = layoutRef.current;
    const x = ((event.clientX - rect.left) / rect.width) * current.view.width;
    const ratio = clamp01((x - PLOT.left) / Math.max(1, current.plotWidth));
    const steps = motionRef.current.steps;
    return ratio * sumDurations(steps) - sumDurations(steps, 0, leftIndex);
  }, []);

  const handlePointerDown = useCallback((event, phaseId, controlIndex) => {
    if (disabled) return;
    if (event.isPrimary === false) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    stopPointerDrag();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      phaseId,
      controlIndex,
      pointerId: event.pointerId,
      target: event.currentTarget,
    };
    setSelectedPhase(phaseId);
    setActiveHandle(`${phaseId}:${controlIndex}`);
    if (typeof event.currentTarget.focus === 'function') {
      event.currentTarget.focus({ preventScroll: true });
    }
  }, [disabled, stopPointerDrag]);

  const handleBoundaryPointerDown = useCallback((event, boundary) => {
    if (disabled) return;
    if (event.isPrimary === false) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    stopPointerDrag();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind: 'boundary',
      leftIndex: boundary.leftIndex,
      rightIndex: boundary.rightIndex,
      pointerId: event.pointerId,
      target: event.currentTarget,
    };
    setActiveHandle(`boundary:${boundary.key}`);
    if (typeof event.currentTarget.focus === 'function') {
      event.currentTarget.focus({ preventScroll: true });
    }
  }, [disabled, stopPointerDrag]);

  const handlePointerMove = useCallback(event => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.kind === 'boundary') {
      const requestedLeft = pointToBoundaryLeft(event, drag.leftIndex);
      if (requestedLeft === null) return;
      event.preventDefault();
      setBoundaryDurations(drag.leftIndex, drag.rightIndex, requestedLeft);
      return;
    }
    const point = pointToCurve(event, drag.phaseId);
    if (!point) return;
    event.preventDefault();
    setCurveValues(drag.phaseId, [
      [drag.controlIndex * 2, point[0]],
      [drag.controlIndex * 2 + 1, point[1]],
    ]);
  }, [pointToBoundaryLeft, pointToCurve, setBoundaryDurations, setCurveValues]);

  const handleKeyDown = useCallback((event, phaseId, controlIndex) => {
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
    setCurveValues(phaseId, [[componentIndex, motionRef.current.steps[phaseId].curve[componentIndex] + delta]]);
  }, [disabled, setCurveValues]);

  const handleBoundaryKeyDown = useCallback((event, leftIndex, rightIndex) => {
    if (disabled) return;
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!direction) return;
    event.preventDefault();
    const stepMs = event.shiftKey ? 100 : 10;
    const leftStep = motionRef.current.steps[MOTION_PHASES[leftIndex].id];
    setBoundaryDurations(leftIndex, rightIndex, Number(leftStep.duration) + direction * stepMs);
  }, [disabled, setBoundaryDurations]);

  const changeCurveField = useCallback((phaseId, componentIndex, rawValue) => {
    if (disabled) return;
    const key = `${phaseId}:curve:${componentIndex}`;
    setDraft(key, rawValue);
    if (rawValue.trim() === '') return;
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return;
    setCurveValues(phaseId, [[componentIndex, number]]);
  }, [disabled, setCurveValues, setDraft]);

  const changeDurationField = useCallback((phaseId, rawValue) => {
    if (disabled) return;
    const key = `${phaseId}:duration`;
    setDraft(key, rawValue);
    if (rawValue.trim() === '') return;
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return;
    setStepDuration(phaseId, number);
  }, [disabled, setDraft, setStepDuration]);

  const applyPreset = useCallback(preset => {
    if (disabled) return;
    stopPointerDrag();
    setDrafts({});
    emitSteps(cloneSteps(preset.steps));
  }, [disabled, emitSteps, stopPointerDrag]);

  const resetMotion = useCallback(() => {
    if (disabled) return;
    stopPointerDrag();
    setDrafts({});
    const defaults = DEFAULT_BOTTLE_SETTINGS.motion;
    const next = { lift: defaults.lift, steps: cloneSteps(defaults.steps) };
    motionRef.current = next;
    onChange(next);
  }, [disabled, onChange, stopPointerDrag]);

  const { view, plotBottom, plotWidth, bandHeight } = layout;
  const timingRows = layout.boundaries.map((ratio, index) => ({
    x: PLOT.left + ratio * plotWidth,
    time: ratio * layout.total,
    row: index % 2,
    anchor: index === 0 ? 'start' : index === layout.boundaries.length - 1 ? 'end' : 'middle',
  }));
  const graphDescription = `Continuous pickup timeline. ${layout.sections.map(section => (
    `${section.label} ${formatMs(section.duration)} milliseconds`
  )).join(', ')}. The vertical bands list the four motion phases; the horizontal axis is elapsed time. Drag any of the eight Bezier control handles to shape its phase. Drag a labeled phase boundary to move time between its two adjacent phases without changing the total. Use arrow keys on a focused handle or boundary, or edit the numeric fields below.`;

  return <div
    className="motion-curve-editor"
    data-disabled={disabled ? 'true' : 'false'}
    aria-disabled={disabled || undefined}
  >
    <div className="motion-curve-editor__header">
      <div className="motion-curve-editor__heading">
        <h4 className="motion-curve-editor__title">Pickup timing</h4>
        <p className="motion-curve-editor__total">
          Total <strong>{formatMs(layout.timing.duration)} ms</strong> · four sequential phases
        </p>
      </div>
      <button
        type="button"
        className="motion-curve-editor__reset"
        onClick={resetMotion}
        disabled={disabled}
      >Reset defaults</button>
    </div>

    <div className="motion-curve-editor__presets" role="group" aria-label="Timing presets">
      <span className="motion-curve-editor__presets-label">Presets</span>
      {MOTION_PRESETS.map(preset => <button
        key={preset.id}
        type="button"
        className="motion-curve-editor__preset"
        aria-pressed={preset.id === activePreset}
        disabled={disabled}
        onClick={() => applyPreset(preset)}
      >
        {preset.label}
        <span>{formatMs(presetTotal(preset.steps))} ms</span>
      </button>)}
    </div>

    <div className="motion-curve-editor__legend" role="group" aria-label="Phase colors">
      {layout.sections.map(section => <span
        key={`legend-${section.id}`}
        className="motion-curve-editor__legend-item"
        data-phase={section.id}
      >
        <span className="motion-curve-editor__swatch" aria-hidden="true" />
        {section.label}
        <small>{formatMs(section.duration)} ms</small>
      </span>)}
    </div>

    <div ref={graphRef} className="motion-curve-editor__graph">
      <svg
        ref={svgRef}
        className="motion-curve-editor__svg"
        viewBox={`0 0 ${view.width} ${view.height}`}
        role="group"
        aria-label={graphDescription}
      >
        <title>Pickup timing timeline</title>
        <desc>{graphDescription}</desc>

        {layout.sections.map(section => <g
          key={`fill-${section.id}`}
          className="motion-curve-editor__section"
          data-phase={section.id}
          data-selected={section.id === selectedPhase ? 'true' : 'false'}
        >
          <rect
            className="motion-curve-editor__section-fill"
            x={section.startX}
            y={PLOT.top}
            width={section.width}
            height={layout.plotHeight}
          />
          <rect
            className="motion-curve-editor__section-band"
            x={section.startX}
            y={HEADER_BAND.y}
            width={section.width}
            height={HEADER_BAND.height}
            rx="4"
          />
          {section.width >= 44 && <text
            className="motion-curve-editor__section-label"
            x={section.startX + section.width / 2}
            y={HEADER_BAND.y + HEADER_BAND.height / 2 + 3}
            textAnchor="middle"
            aria-hidden="true"
          >{section.width < 96 ? section.label : `${section.label} · ${formatMs(section.duration)} ms`}</text>}
        </g>)}

        <g aria-hidden="true">
          {[0, layout.boundaries.length - 1].map(index => {
            const x = PLOT.left + layout.boundaries[index] * plotWidth;
            return <line
              key={`vertical-${index}`}
              className="motion-curve-editor__grid motion-curve-editor__grid--vertical"
              x1={x}
              y1={PLOT.top}
              x2={x}
              y2={plotBottom}
            />;
          })}
          {[0, 1, 2, 3, 4].map(index => {
            const y = plotBottom - index * bandHeight;
            return <line
              key={`horizontal-${index}`}
              className="motion-curve-editor__grid motion-curve-editor__grid--horizontal"
              x1={PLOT.left}
              y1={y}
              x2={PLOT.left + plotWidth}
              y2={y}
            />;
          })}
        </g>

        {layout.sections.map(section => <g
          key={`curve-${section.id}`}
          data-phase={section.id}
        >
          <line
            className="motion-curve-editor__baseline"
            x1={section.startX}
            y1={section.bandBottom}
            x2={section.endX}
            y2={section.bandTop}
            aria-hidden="true"
          />
          <path
            className="motion-curve-editor__curve"
            d={`M ${section.startX} ${section.bandBottom} C ${section.handleOne.x} ${section.handleOne.y} ${section.handleTwo.x} ${section.handleTwo.y} ${section.endX} ${section.bandTop}`}
            aria-hidden="true"
          />
          <line
            className="motion-curve-editor__control-line"
            x1={section.startX}
            y1={section.bandBottom}
            x2={section.handleOne.x}
            y2={section.handleOne.y}
            aria-hidden="true"
          />
          <line
            className="motion-curve-editor__control-line"
            x1={section.endX}
            y1={section.bandTop}
            x2={section.handleTwo.x}
            y2={section.handleTwo.y}
            aria-hidden="true"
          />
          <circle
            className="motion-curve-editor__endpoint"
            cx={section.startX}
            cy={section.bandBottom}
            r="2.6"
            aria-hidden="true"
          />
          <circle
            className="motion-curve-editor__endpoint"
            cx={section.endX}
            cy={section.bandTop}
            r="2.6"
            aria-hidden="true"
          />
        </g>)}

        {layout.sections.flatMap(section => [0, 1].map(controlIndex => <rect
          key={`${section.id}:${controlIndex}:hit`}
          className="motion-curve-editor__handle-hit"
          x={section.startX + section.width * controlIndex / 2}
          y={section.bandTop}
          width={section.width / 2}
          height={bandHeight}
          data-phase={section.id}
          onPointerDown={event => handlePointerDown(event, section.id, controlIndex)}
          onPointerMove={handlePointerMove}
          onPointerUp={stopPointerDrag}
          onPointerCancel={stopPointerDrag}
          onLostPointerCapture={stopPointerDrag}
          aria-hidden="true"
        />))}

        {layout.boundaryHandles.map(boundary => {
          const x = boundary.x;
          const anchor = x > PLOT.left + plotWidth * 0.72 ? 'end'
            : x < PLOT.left + plotWidth * 0.18 ? 'start' : 'middle';
          const labelX = anchor === 'start' ? x + 2 : anchor === 'end' ? x - 2 : x;
          const [minDuration, maxDuration] = BOTTLE_MOTION_BOUNDS.stepDuration;
          const valueMin = boundary.prefix + Math.max(minDuration, boundary.pairTotal - maxDuration);
          const valueMax = boundary.prefix + Math.min(maxDuration, boundary.pairTotal - minDuration);
          const active = activeHandle === `boundary:${boundary.key}`;
          return <g
            key={`boundary-${boundary.key}`}
            className="motion-curve-editor__boundary"
            data-phase={MOTION_PHASES[boundary.leftIndex].id}
            data-active={active ? 'true' : 'false'}
          >
            <text
              className="motion-curve-editor__boundary-label"
              x={labelX}
              y={PLOT.top - 16}
              textAnchor={anchor}
              aria-hidden="true"
            >
              <tspan x={labelX}>{`${boundary.leftLabel}/${boundary.rightLabel}`}</tspan>
              <tspan
                className="motion-curve-editor__boundary-time"
                x={labelX}
                dy="10"
              >{`${formatMs(boundary.time)} ms`}</tspan>
            </text>
            <line
              className="motion-curve-editor__boundary-line"
              x1={x}
              y1={PLOT.top}
              x2={x}
              y2={plotBottom}
              aria-hidden="true"
            />
            <line
              className="motion-curve-editor__boundary-grip"
              x1={x - 4}
              y1={PLOT.top}
              x2={x + 4}
              y2={PLOT.top}
              aria-hidden="true"
            />
            <line
              className="motion-curve-editor__boundary-grip"
              x1={x - 4}
              y1={plotBottom}
              x2={x + 4}
              y2={plotBottom}
              aria-hidden="true"
            />
            <rect
              className="motion-curve-editor__boundary-hit"
              x={x - 6}
              y={PLOT.top}
              width="12"
              height={layout.plotHeight}
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-disabled={disabled || undefined}
              aria-label={`Move the boundary between ${boundary.leftLabel} and ${boundary.rightLabel}`}
              aria-orientation="horizontal"
              aria-valuemin={valueMin}
              aria-valuemax={valueMax}
              aria-valuenow={boundary.time}
              aria-valuetext={`${formatMs(boundary.time)} milliseconds. ${boundary.leftLabel} ${formatMs(boundary.leftDuration)} milliseconds, ${boundary.rightLabel} ${formatMs(boundary.rightDuration)} milliseconds.`}
              onPointerDown={event => handleBoundaryPointerDown(event, boundary)}
              onPointerMove={handlePointerMove}
              onPointerUp={stopPointerDrag}
              onPointerCancel={stopPointerDrag}
              onLostPointerCapture={stopPointerDrag}
              onKeyDown={event => handleBoundaryKeyDown(event, boundary.leftIndex, boundary.rightIndex)}
              onBlur={stopPointerDrag}
            />
          </g>;
        })}

        {layout.sections.flatMap(section => [0, 1].map(controlIndex => {
          const point = controlIndex === 0 ? section.handleOne : section.handleTwo;
          const time = section.curve[controlIndex * 2];
          const progress = section.curve[controlIndex * 2 + 1];
          const key = `${section.id}:${controlIndex}`;
          return <circle
            key={key}
            className="motion-curve-editor__handle"
            data-phase={section.id}
            data-active={activeHandle === key ? 'true' : 'false'}
            cx={point.x}
            cy={point.y}
            r="4.5"
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled || undefined}
            aria-label={`${section.label} control point ${controlIndex + 1}. Time ${formatValue(time)}, progress ${formatValue(progress)}. Drag, or press arrow keys; hold Shift for larger steps.`}
            onPointerDown={event => handlePointerDown(event, section.id, controlIndex)}
            onPointerMove={handlePointerMove}
            onPointerUp={stopPointerDrag}
            onPointerCancel={stopPointerDrag}
            onLostPointerCapture={stopPointerDrag}
            onKeyDown={event => handleKeyDown(event, section.id, controlIndex)}
            onFocus={() => setSelectedPhase(section.id)}
            onBlur={stopPointerDrag}
          />;
        }))}

        <g className="motion-curve-editor__axis" aria-hidden="true">
          <text
            className="motion-curve-editor__axis-title"
            x="14"
            y={PLOT.top + layout.plotHeight / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${PLOT.top + layout.plotHeight / 2})`}
          >Motion phases</text>
          {layout.sections.map(section => <text
            key={`phase-label-${section.id}`}
            className="motion-curve-editor__tick motion-curve-editor__tick--phase"
            data-phase={section.id}
            x={PLOT.left - 8}
            y={(section.bandTop + section.bandBottom) / 2}
            textAnchor="end"
            dominantBaseline="middle"
          >{section.label}</text>)}
          <text
            className="motion-curve-editor__axis-title"
            x={PLOT.left}
            y={view.height - 8}
            textAnchor="start"
          >Time (ms)</text>
          {timingRows.map((tick, index) => <g key={`time-${index}`}>
            <line
              className="motion-curve-editor__tick-mark"
              x1={tick.x}
              y1={plotBottom}
              x2={tick.x}
              y2={plotBottom + 4}
            />
            <text
              className="motion-curve-editor__tick"
              x={tick.x}
              y={plotBottom + (tick.row === 0 ? 17 : 32)}
              textAnchor={tick.anchor}
            >{formatMs(tick.time)}</text>
          </g>)}
        </g>
      </svg>
    </div>

    <div className="motion-curve-editor__sections" role="group" aria-label="Phase timing values">
      {layout.sections.map(section => {
        const step = motion.steps[section.id];
        const durationKey = `${section.id}:duration`;
        const liftKey = LIFT_DRAFT_KEY;
        return <fieldset
          key={section.id}
          className="motion-curve-editor__section-controls"
          data-phase={section.id}
          data-selected={section.id === selectedPhase ? 'true' : 'false'}
          onFocusCapture={() => setSelectedPhase(section.id)}
        >
          <legend className="motion-curve-editor__section-legend">
            <span className="motion-curve-editor__swatch" aria-hidden="true" />
            {section.label}
          </legend>
          <div className="motion-curve-editor__control-grid">
            <label className="motion-curve-editor__control">
              <span>Duration <small>ms</small></span>
              <input
                type="number"
                inputMode="numeric"
                min={BOTTLE_MOTION_BOUNDS.stepDuration[0]}
                max={BOTTLE_MOTION_BOUNDS.stepDuration[1]}
                step="1"
                value={drafts[durationKey] ?? formatMs(step.duration)}
                disabled={disabled}
                aria-label={`${section.label} duration in milliseconds`}
                onChange={event => changeDurationField(section.id, event.target.value)}
                onBlur={() => clearDraft(durationKey)}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
              />
            </label>
            {section.id === 'lift' && <label className="motion-curve-editor__control">
              <span>Lift height <small>px</small></span>
              <input
                type="number"
                inputMode="decimal"
                min={BOTTLE_MOTION_BOUNDS.lift[0]}
                max={BOTTLE_MOTION_BOUNDS.lift[1]}
                step="0.5"
                value={drafts[liftKey] ?? formatValue(motion.lift)}
                disabled={disabled}
                aria-label="Lift height in pixels"
                onChange={event => changeLiftField(event.target.value)}
                onBlur={() => clearDraft(liftKey)}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
              />
            </label>}
            {CURVE_FIELDS.map((field, componentIndex) => {
              const key = `${section.id}:curve:${componentIndex}`;
              return <label key={field.label} className="motion-curve-editor__control">
                <span>{field.label}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1"
                  step="0.01"
                  value={drafts[key] ?? formatValue(step.curve[componentIndex])}
                  disabled={disabled}
                  aria-label={`${section.label} ${field.description}`}
                  onChange={event => changeCurveField(section.id, componentIndex, event.target.value)}
                  onBlur={() => clearDraft(key)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
              </label>;
            })}
          </div>
        </fieldset>;
      })}
    </div>

    <p className="motion-curve-editor__note">Each band is one motion phase; section widths follow duration. Drag a Bezier handle to shape a phase, or drag a labeled phase boundary to move time between two adjacent phases while keeping the total fixed. Use arrow keys on a focused handle or boundary, or enter exact values. Return plays the same curves in reverse.</p>
  </div>;
}
