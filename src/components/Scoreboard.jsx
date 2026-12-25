import React, { useState } from 'react';

function ballBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-600 text-white' };
  if (ball.extraType === 'wide') return { label: 'Wd', cls: 'bg-amber-600 text-white' };
  if (ball.extraType === 'noball') return { label: 'Nb', cls: 'bg-amber-600 text-white' };
  if (ball.batterRuns === 6) return { label: '6', cls: 'bg-violet-600 text-white' };
  if (ball.batterRuns === 4) return { label: '4', cls: 'bg-emerald-600 text-white' };
  return { label: String(ball.batterRuns), cls: 'bg-slate-800 text-slate-200' };
}

export default function Scoreboard({ scorecard, matchTitle, connectionStatus, isOffline }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const text = `Krikbuzz Live: ${scorecard.battingTeam} ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs} ov, RR ${scorecard.runRate.toFixed(2)}) — ${scorecard.statusText}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Krikbuzz Live Score', text, url: window.location.href });
        return;
      } catch {
        // User cancelled or share failed — fall back to copy
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${window.location.href}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore if clipboard blocked
    }
  }
  const statusStyles = {
    live: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    connecting: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    reconnecting: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    offline: 'bg-slate-700/60 text-slate-300 border-slate-600',
  };
  const label = isOffline
    ? 'OFFLINE CACHE'
    : connectionStatus === 'live'
    ? 'LIVE'
    : connectionStatus.toUpperCase();

  return (
    <section
      aria-label="Live scoreboard"
      className="rounded-2xl bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-900 border border-emerald-500/20 p-4 sm:p-6 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="text-xs font-medium text-emerald-300 uppercase tracking-wider">
            {matchTitle || 'India vs Australia — Live Demo'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            Innings {scorecard.innings} of 2
            {scorecard.target ? ` • Target ${scorecard.target}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share current score"
            className="rounded-full border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {copied ? 'Copied!' : 'Share'}
          </button>
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              statusStyles[isOffline ? 'offline' : connectionStatus] || statusStyles.connecting
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isOffline
                  ? 'bg-slate-400'
                  : connectionStatus === 'live'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-amber-400'
              }`}
            />
            {label}
          </span>
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold text-emerald-400">
              {scorecard.battingTeam}
            </span>
            <span
              className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums"
              aria-label={`${scorecard.battingTeam} ${scorecard.runs} for ${scorecard.wickets}`}
            >
              {scorecard.runs}/{scorecard.wickets}
            </span>
          </div>
          <p className="text-sm text-slate-300 mt-1">{scorecard.statusText}</p>
        </div>

        <div className="flex gap-4 text-right flex-wrap">
          <div>
            <p className="text-xs text-slate-400 uppercase">Overs</p>
            <p className="text-2xl font-bold text-white tabular-nums">{scorecard.overs}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase">CRR</p>
            <p className="text-2xl font-bold text-emerald-300 tabular-nums">
              {scorecard.runRate.toFixed(2)}
            </p>
          </div>
          {scorecard.requiredRunRate !== null && scorecard.requiredRunRate !== undefined && (
            <div>
              <p className="text-xs text-slate-400 uppercase">RRR</p>
              <p className="text-2xl font-bold text-amber-300 tabular-nums">
                {scorecard.requiredRunRate.toFixed(2)}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Current Partnership */}
      {scorecard.partnership && (scorecard.partnership.runs > 0 || scorecard.partnership.balls > 0) && (
        <div className="mt-3 text-xs text-slate-300 flex items-center gap-2 flex-wrap">
          <span className="text-slate-400">Partnership:</span>
          <strong className="text-white tabular-nums">
            {scorecard.partnership.runs} ({scorecard.partnership.balls})
          </strong>
          {scorecard.partnership.batters?.length > 0 && (
            <span className="text-slate-400">
              • {scorecard.partnership.batters.join(' & ')}
            </span>
          )}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center gap-1.5 flex-wrap">
        <span className="text-xs text-slate-400 shrink-0 mr-1">
          Recent (Inn {scorecard.innings}):
        </span>
        {scorecard.recentBalls.length === 0 ? (
          <span className="text-xs text-slate-500">No balls in this innings yet</span>
        ) : (
          scorecard.recentBalls.slice(-6).map((ball) => {
            const badge = ballBadge(ball);
            return (
              <span
                key={ball.seq}
                title={`Over ${ball.over} (${ball.over - 1}.${ball.ballInOver}): ${ball.description}`}
                className={`h-7 min-w-7 px-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center shrink-0 ${badge.cls}`}
              >
                {badge.label}
              </span>
            );
          })
        )}
      </div>
    </section>
  );
}
