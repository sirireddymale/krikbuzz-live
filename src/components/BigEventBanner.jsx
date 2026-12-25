import React from 'react';

export default function BigEventBanner({ event }) {
  if (!event) return null;

  const styles = {
    '4': {
      title: 'FOUR!',
      sub: `${event.batter} finds the boundary`,
      cls: 'bg-emerald-600 border-emerald-300 text-white shadow-emerald-900/60',
    },
    '6': {
      title: 'SIX!',
      sub: `${event.batter} sends it out of the park!`,
      cls: 'bg-violet-600 border-violet-300 text-white shadow-violet-900/60',
    },
    W: {
      title: 'WICKET!',
      sub: `${event.batter} is out (${event.wicketKind || 'out'})`,
      cls: 'bg-rose-600 border-rose-300 text-white shadow-rose-900/60',
    },
  };

  const config = styles[event.kind];
  if (!config) return null;

  return (
    <div
      key={event.seq}
      role="status"
      aria-live="assertive"
      className={`event-pop fixed top-20 left-1/2 z-40 rounded-2xl border-2 px-6 py-3 text-center shadow-2xl pointer-events-none ${config.cls}`}
      style={{ transform: 'translate(-50%, 0%)' }}
    >
      <div className="text-3xl font-black tracking-wider">{config.title}</div>
      <div className="text-xs font-semibold opacity-95 mt-0.5">{config.sub}</div>
    </div>
  );
}
