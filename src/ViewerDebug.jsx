import React, { useEffect, useState } from 'react';

export default function ViewerDebug({ phase, infoResult, motionResult = null }) {
  const [liveMs, setLiveMs] = useState(null);
  const active = phase === 'info' || phase === 'opening' || phase === 'closing';

  useEffect(() => {
    if (!active) {
      setLiveMs(null);
      return undefined;
    }
    const startedAt = performance.now();
    setLiveMs(0);
    const interval = window.setInterval(() => setLiveMs(performance.now() - startedAt), 50);
    return () => window.clearInterval(interval);
  }, [phase, active]);

  const previewLabel = motionResult ? (motionResult.phase === 'closing' ? 'Return preview' : 'Pickup preview') : null;
  const completed = phase === 'open' && infoResult?.state === 'completed';
  const alreadyPositioned = phase === 'open' && infoResult?.state === 'already-positioned';
  const state = phase === 'info' ? 'Animating…'
    : phase === 'opening' ? 'Picking up…'
      : phase === 'closing' ? 'Returning…'
        : alreadyPositioned ? 'Already in position'
          : completed ? 'Completed'
            : motionResult ? 'Preview complete'
              : 'No animation yet';

  return <aside className="viewer-debug" aria-label="Viewer diagnostics">
    <p className="viewer-debug-heading">{previewLabel ?? 'Direct entry — no pickup'}</p>
    <p className="viewer-debug-state">Phase: {phase}</p>
    <p className="viewer-debug-state"><span className={`viewer-debug-ping${active ? ' is-active' : ''}`} aria-hidden="true" />{state}</p>
    {active && <p className="viewer-debug-state">Elapsed: {liveMs === null ? <span aria-hidden="true">—</span> : <output className="viewer-debug-number" aria-live="off">{liveMs.toFixed(0)} ms</output>}</p>}
    {!active && completed && <p className="viewer-debug-state">Elapsed: <output className="viewer-debug-number" aria-live="off">{infoResult.elapsedMs.toFixed(0)} ms</output></p>}
    {!active && motionResult && <p className="viewer-debug-state">{previewLabel}: <output className="viewer-debug-number" aria-live="off">{motionResult.elapsedMs.toFixed(0)} ms</output></p>}
    {!active && !completed && !motionResult && <p className="viewer-debug-state">Elapsed: <span aria-hidden="true">—</span></p>}
  </aside>;
}
