import React from 'react';

export default function HomeView({
  matchTitle,
  scorecard,
  connectionStatus,
  isOffline,
  leaderboard,
  onNavigate,
  onOpenMatchTab,
}) {
  const topFan = leaderboard[0];

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => onNavigate('live')}
        className="w-full text-left rounded-2xl bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-900 border border-emerald-500/30 p-5 shadow-lg hover:border-emerald-400/50 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            {matchTitle}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            {isOffline ? 'OFFLINE' : connectionStatus === 'live' ? 'LIVE' : connectionStatus.toUpperCase()}
          </span>
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <span className="text-base font-bold text-emerald-400 mr-2">
              {scorecard.battingTeam}
            </span>
            <span className="text-4xl font-extrabold text-white tabular-nums">
              {scorecard.runs}/{scorecard.wickets}
            </span>
            <span className="text-sm text-slate-300 ml-2 tabular-nums">
              ({scorecard.overs} ov)
            </span>
          </div>
          <span className="text-xs font-semibold text-emerald-300">
            Tap to watch live →
          </span>
        </div>

        <p className="text-xs text-slate-300 mt-2">{scorecard.statusText}</p>

        {scorecard.innings1Summary && scorecard.innings === 2 && (
          <p className="text-[11px] text-slate-400 mt-1">
            {scorecard.innings1Summary.battingTeam}: {scorecard.innings1Summary.runs}/
            {scorecard.innings1Summary.wickets} ({scorecard.innings1Summary.overs} ov)
          </p>
        )}
      </button>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onOpenMatchTab('scorecard')}
          className="rounded-xl bg-slate-900 border border-slate-800 p-4 text-left hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <p className="text-xs text-slate-400">Full Scorecard</p>
          <p className="text-sm font-bold text-white mt-1">Batting &amp; Bowling</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenMatchTab('predict')}
          className="rounded-xl bg-slate-900 border border-slate-800 p-4 text-left hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <p className="text-xs text-slate-400">Predict Next Over</p>
          <p className="text-sm font-bold text-emerald-400 mt-1">
            {scorecard.nextOpenOver
              ? `${scorecard.nextOpenOver.isNextMatch ? 'Next · ' : ''}Inn ${scorecard.nextOpenOver.innings} Ov ${scorecard.nextOpenOver.over} Open`
              : 'Live Picks'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenMatchTab('chat')}
          className="rounded-xl bg-slate-900 border border-slate-800 p-4 text-left hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <p className="text-xs text-slate-400">Fan Chat</p>
          <p className="text-sm font-bold text-white mt-1">Join the crowd</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenMatchTab('ask')}
          className="rounded-xl bg-slate-900 border border-slate-800 p-4 text-left hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <p className="text-xs text-slate-400">Ask the Match</p>
          <p className="text-sm font-bold text-white mt-1">Verified AI Q&amp;A</p>
        </button>
      </div>

      <section
        aria-label="Top fan preview"
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex items-center justify-between gap-3"
      >
        <div>
          <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
            Prediction Leader
          </p>
          {topFan ? (
            <p className="text-sm text-white font-bold mt-1">
              #1 {topFan.name}{' '}
              <span className="text-emerald-400 font-semibold">
                ({topFan.points} pts)
              </span>
            </p>
          ) : (
            <p className="text-xs text-slate-400 mt-1">
              No scored predictions yet — make the first pick!
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          View All
        </button>
      </section>
    </div>
  );
}
