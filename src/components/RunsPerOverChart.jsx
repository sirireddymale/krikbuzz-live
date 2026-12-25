import React from 'react';

export default function RunsPerOverChart({ scorecard }) {
  const maxOvers = scorecard.oversPerInnings || 3;
  const inn1 = new Map((scorecard.innings1OverTotals || []).map((o) => [o.over, o.runs]));
  const inn2 = new Map((scorecard.innings2OverTotals || []).map((o) => [o.over, o.runs]));

  const hasData = inn1.size > 0 || inn2.size > 0;
  if (!hasData) return null;

  const allValues = [...inn1.values(), ...inn2.values(), 6];
  const maxRuns = Math.max(...allValues);
  const overs = Array.from({ length: maxOvers }, (_, i) => i + 1);

  return (
    <section
      aria-label="Runs per over chart"
      className="rounded-2xl bg-slate-900 border border-slate-800 p-4"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
          Runs Per Over
        </h2>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />
            Inn 1 (IND)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500 inline-block" />
            Inn 2 (AUS)
          </span>
        </div>
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${maxOvers}, minmax(0, 1fr))` }}>
        {overs.map((ov) => {
          const r1 = inn1.get(ov);
          const r2 = inn2.get(ov);
          const h1 = r1 !== undefined ? Math.max(8, Math.round((r1 / maxRuns) * 100)) : 0;
          const h2 = r2 !== undefined ? Math.max(8, Math.round((r2 / maxRuns) * 100)) : 0;

          return (
            <div key={ov} className="flex flex-col items-center">
              <div className="h-24 w-full flex items-end justify-center gap-2 border-b border-slate-800 pb-1">
                <div className="flex flex-col items-center justify-end h-full w-6">
                  {r1 !== undefined && (
                    <>
                      <span className="text-[10px] font-bold text-emerald-300 tabular-nums mb-0.5">
                        {r1}
                      </span>
                      <div
                        className="w-full rounded-t bg-emerald-500 transition-all"
                        style={{ height: `${h1}%` }}
                        aria-label={`Innings 1 Over ${ov}: ${r1} runs`}
                      />
                    </>
                  )}
                </div>

                <div className="flex flex-col items-center justify-end h-full w-6">
                  {r2 !== undefined && (
                    <>
                      <span className="text-[10px] font-bold text-sky-300 tabular-nums mb-0.5">
                        {r2}
                      </span>
                      <div
                        className="w-full rounded-t bg-sky-500 transition-all"
                        style={{ height: `${h2}%` }}
                        aria-label={`Innings 2 Over ${ov}: ${r2} runs`}
                      />
                    </>
                  )}
                </div>
              </div>
              <span className="text-[11px] text-slate-400 mt-1.5 font-medium">Over {ov}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
