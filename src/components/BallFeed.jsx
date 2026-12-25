import React from 'react';

function badgeFor(ball) {
  if (ball.isWicket) return { text: 'W', cls: 'bg-rose-600 text-white' };
  if (ball.extraType === 'wide') return { text: 'Wd', cls: 'bg-amber-600 text-white' };
  if (ball.extraType === 'noball') return { text: 'Nb', cls: 'bg-amber-600 text-white' };
  if (ball.batterRuns === 6) return { text: '6', cls: 'bg-violet-600 text-white' };
  if (ball.batterRuns === 4) return { text: '4', cls: 'bg-emerald-600 text-white' };
  return { text: String(ball.batterRuns ?? 0), cls: 'bg-slate-800 text-slate-200' };
}

export default function BallFeed({ balls, loading, error }) {
  if (loading && balls.length === 0) {
    return (
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 text-center text-sm text-slate-400">
        Loading live deliveries...
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div
        role="alert"
        className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-4 text-sm text-rose-200"
      >
        {error}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 text-center text-sm text-slate-400">
        No balls bowled yet. The demo match starts every 2.5 seconds.
      </div>
    );
  }

  const latestFirst = [...balls].reverse().slice(0, 40);

  return (
    <section aria-label="Ball by ball feed" className="space-y-2.5">
      {latestFirst.map((ball) => {
        const badge = badgeFor(ball);
        const sourceLabel =
          ball.commentarySource === 'ai' || ball.commentarySource === 'cache'
            ? 'AI'
            : ball.commentarySource === 'template'
            ? 'Auto'
            : null;
        return (
          <article
            key={ball.seq}
            className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 flex gap-3 items-start"
          >
            <div className="shrink-0 flex flex-col items-center gap-1">
              <span
                aria-label={`Ball result ${badge.text}`}
                className={`h-9 w-9 rounded-full inline-flex items-center justify-center text-sm font-extrabold ${badge.cls}`}
              >
                {badge.text}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {ball.over - 1}.{ball.ballInOver}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  Inn {ball.innings} • Over {ball.over}
                </span>
                <span className="tabular-nums">#{ball.seq}</span>
              </div>
              <p className="text-sm font-medium text-slate-100 mt-0.5">{ball.description}</p>
              {ball.commentary && (
                <p className="text-xs text-emerald-300/90 mt-1 italic">
                  {sourceLabel && (
                    <span className="not-italic text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 mr-1.5 rounded bg-slate-800 text-slate-300">
                      {sourceLabel}
                    </span>
                  )}
                  {ball.commentary}
                </p>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
