import React, { useState } from 'react';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'wicket', label: 'Wickets' },
  { id: 'six', label: 'Sixes' },
  { id: 'four', label: 'Fours' },
  { id: 'milestone', label: 'Milestones' },
];

const KIND_STYLE = {
  wicket: { badge: 'W', cls: 'bg-rose-600 text-white' },
  six: { badge: '6', cls: 'bg-violet-600 text-white' },
  four: { badge: '4', cls: 'bg-emerald-600 text-white' },
  milestone: { badge: '★', cls: 'bg-amber-500 text-slate-950' },
};

const EMPTY_LABELS = {
  all: 'key moments',
  wicket: 'wickets',
  six: 'sixes',
  four: 'fours',
  milestone: 'milestones',
};

export default function KeyMomentsTimeline({ moments = [] }) {
  const [filter, setFilter] = useState('all');

  const visible = filter === 'all' ? moments : moments.filter((m) => m.kind === filter);

  return (
    <section aria-label="Key moments timeline" className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              filter === f.id
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400">
          No {EMPTY_LABELS[filter] || 'key moments'} yet in this match.
        </div>
      ) : (
        <ol className="space-y-2">
          {visible.map((m, idx) => {
            const style = KIND_STYLE[m.kind] || KIND_STYLE.milestone;
            return (
              <li
                key={`${m.seq}-${m.kind}-${idx}`}
                className="rounded-xl bg-slate-900 border border-slate-800 p-3 flex items-start gap-3"
              >
                <span
                  className={`h-8 w-8 rounded-full inline-flex items-center justify-center text-xs font-extrabold shrink-0 ${style.cls}`}
                >
                  {style.badge}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>Inn {m.innings} • {m.over} ov</span>
                  </div>
                  <p className="text-sm font-bold text-white mt-0.5">{m.title}</p>
                  <p className="text-xs text-slate-300">{m.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
