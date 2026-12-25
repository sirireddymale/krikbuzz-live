import React from 'react';

function InningsCard({ label, summary, isCurrentInnings, matchEnded, onSelectPlayer }) {
  if (!summary) {
    return (
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-xs text-slate-400">
        {label}: Innings has not started yet.
      </div>
    );
  }

  // Exact striker is stored as partnership.batters[0] (from creaseBatters[0])
  const showCrease = isCurrentInnings && !matchEnded;
  const strikerName = showCrease ? summary.partnership?.batters?.[0] || null : null;
  const nonStrikerName = showCrease ? summary.partnership?.batters?.[1] || null : null;

  return (
    <section
      aria-label={`${label} scorecard`}
      className="rounded-2xl bg-slate-900 border border-slate-800 p-3 sm:p-4 space-y-4"
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-2.5 flex-wrap">
        <h3 className="text-sm font-bold text-white">
          {label} · {summary.battingTeam}
        </h3>
        <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
          {summary.runs}/{summary.wickets} ({summary.overs} ov)
        </span>
      </div>

      {/* Batting */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
          Batting ({summary.battingTeam})
        </h4>
        <div className="w-full">
          <table className="w-full text-left text-xs table-fixed">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-1.5 pr-2 w-[46%] sm:w-[40%]">Batter</th>
                <th className="py-1.5 px-1 text-right">
                  <span className="sm:hidden">R</span>
                  <span className="hidden sm:inline">Runs</span>
                </th>
                <th className="py-1.5 px-1 text-right">
                  <span className="sm:hidden">B</span>
                  <span className="hidden sm:inline">Balls</span>
                </th>
                <th className="py-1.5 px-1 text-right">4s</th>
                <th className="py-1.5 px-1 text-right">6s</th>
                <th className="py-1.5 pl-1 text-right w-[16%] sm:w-[16%]">
                  <span className="sm:hidden">SR</span>
                  <span className="hidden sm:inline">Strike Rate</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {summary.batters.map((b) => {
                const isStriker = !b.out && strikerName === b.name;
                const isAtCrease = !b.out && (isStriker || nonStrikerName === b.name);
                return (
                  <tr key={b.name} className={isStriker ? 'bg-emerald-950/25' : ''}>
                    <td className="py-2 pr-2 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onSelectPlayer && onSelectPlayer({ name: b.name, team: summary.battingTeam })}
                          className="text-left text-white font-semibold hover:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded truncate"
                        >
                          {b.name}
                          {!b.out && <span className="text-emerald-400 ml-0.5">*</span>}
                        </button>
                        {isStriker && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 shrink-0">
                            On strike
                          </span>
                        )}
                        {!isStriker && isAtCrease && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                            At crease
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{b.dismissal}</div>
                    </td>
                    <td className="py-2 px-1 text-right font-bold text-white tabular-nums">{b.runs}</td>
                    <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.balls}</td>
                    <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.fours}</td>
                    <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.sixes}</td>
                    <td className="py-2 pl-1 text-right text-slate-300 tabular-nums">{b.sr.toFixed(1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Extras & Total */}
      <div className="rounded-lg bg-slate-950/60 border border-slate-800 divide-y divide-slate-800 text-xs">
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-slate-400 font-medium">Extras</span>
          <span className="text-slate-200 tabular-nums">
            <strong className="text-white">{summary.extras}</strong> (wd {summary.wides}, nb {summary.noballs})
          </span>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-900/50">
          <span className="text-white font-bold">Total</span>
          <span className="text-emerald-400 font-extrabold tabular-nums">
            {summary.runs}/{summary.wickets} ({summary.overs} ov, RR {summary.runRate.toFixed(2)})
          </span>
        </div>
      </div>

      {/* Fall of Wickets */}
      {summary.fallOfWickets?.length > 0 && (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Fall of Wickets
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {summary.fallOfWickets.map((fow) => (
              <span
                key={`${fow.wicket}-${fow.over}`}
                className="text-[11px] rounded-full bg-rose-950/40 border border-rose-500/30 text-rose-200 px-2.5 py-0.5 tabular-nums"
              >
                {fow.wicket}-{fow.score} ({fow.batter}, {fow.over})
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Bowling */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
          Bowling ({summary.bowlingTeam})
        </h4>
        <div className="w-full">
          <table className="w-full text-left text-xs table-fixed">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-1.5 pr-2 w-[44%] sm:w-[40%]">Bowler</th>
                <th className="py-1.5 px-1 text-right">
                  <span className="sm:hidden">O</span>
                  <span className="hidden sm:inline">Overs</span>
                </th>
                <th className="py-1.5 px-1 text-right">
                  <span className="sm:hidden">R</span>
                  <span className="hidden sm:inline">Runs</span>
                </th>
                <th className="py-1.5 px-1 text-right">
                  <span className="sm:hidden">W</span>
                  <span className="hidden sm:inline">Wickets</span>
                </th>
                <th className="py-1.5 pl-1 text-right w-[18%]">
                  <span className="sm:hidden">Econ</span>
                  <span className="hidden sm:inline">Economy</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {summary.bowlers.map((bo) => (
                <tr key={bo.name}>
                  <td className="py-2 pr-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer && onSelectPlayer({ name: bo.name, team: summary.bowlingTeam })}
                      className="text-left text-white font-semibold hover:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded truncate"
                    >
                      {bo.name}
                    </button>
                  </td>
                  <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{bo.overs}</td>
                  <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{bo.runsConceded}</td>
                  <td className="py-2 px-1 text-right font-bold text-rose-400 tabular-nums">{bo.wickets}</td>
                  <td className="py-2 pl-1 text-right text-slate-300 tabular-nums">{bo.econ.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Short legend */}
      <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/70">
        * = not out • SR = Strike Rate (runs per 100 balls) • Econ = Economy (runs per over)
      </p>
    </section>
  );
}

export default function FullScorecard({ scorecard, onSelectPlayer }) {
  if (!scorecard.innings1Summary && !scorecard.innings2Summary) {
    return (
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 text-center text-sm text-slate-400">
        Scorecard will appear as soon as the first ball is bowled.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400">
        Tap any player name to inspect their live stats.
      </p>
      {scorecard.innings2Summary && (
        <InningsCard
          label="Innings 2"
          summary={scorecard.innings2Summary}
          isCurrentInnings={scorecard.innings === 2}
          matchEnded={scorecard.matchEnded}
          onSelectPlayer={onSelectPlayer}
        />
      )}
      <InningsCard
        label="Innings 1"
        summary={scorecard.innings1Summary}
        isCurrentInnings={scorecard.innings === 1}
        matchEnded={scorecard.matchEnded}
        onSelectPlayer={onSelectPlayer}
      />
    </div>
  );
}
