import React from 'react';

function InningsCard({ label, summary, onSelectPlayer }) {
  if (!summary) {
    return (
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-xs text-slate-400">
        {label}: Innings has not started yet.
      </div>
    );
  }

  return (
    <section
      aria-label={`${label} scorecard`}
      className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4"
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-2.5">
        <h3 className="text-sm font-bold text-white">
          {label} · {summary.battingTeam}
        </h3>
        <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
          {summary.runs}/{summary.wickets} ({summary.overs} ov)
        </span>
      </div>

      {/* Batting Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-1.5 pr-2">Batter</th>
              <th className="py-1.5 px-1 text-right">R</th>
              <th className="py-1.5 px-1 text-right">B</th>
              <th className="py-1.5 px-1 text-right">4s</th>
              <th className="py-1.5 px-1 text-right">6s</th>
              <th className="py-1.5 pl-1 text-right">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {summary.batters.map((b) => (
              <tr key={b.name}>
                <td className="py-2 pr-2">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer && onSelectPlayer({ name: b.name, team: summary.battingTeam })}
                    className="text-left text-white font-semibold hover:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
                  >
                    {b.name}
                    {!b.out && <span className="text-emerald-400 ml-0.5">*</span>}
                  </button>
                  <div className="text-[11px] text-slate-400">{b.dismissal}</div>
                </td>
                <td className="py-2 px-1 text-right font-bold text-white tabular-nums">{b.runs}</td>
                <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.balls}</td>
                <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.fours}</td>
                <td className="py-2 px-1 text-right text-slate-300 tabular-nums">{b.sixes}</td>
                <td className="py-2 pl-1 text-right text-slate-300 tabular-nums">{b.sr.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Extras */}
      <div className="rounded-lg bg-slate-950/60 border border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
        <span className="text-slate-400 font-medium">Extras</span>
        <span className="text-slate-200 tabular-nums">
          <strong className="text-white">{summary.extras}</strong> (wd {summary.wides}, nb {summary.noballs})
        </span>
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

      {/* Bowling Table */}
      <div className="overflow-x-auto pt-1">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Bowling ({summary.bowlingTeam})
        </h4>
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-1.5 pr-2">Bowler</th>
              <th className="py-1.5 px-1 text-right">O</th>
              <th className="py-1.5 px-1 text-right">R</th>
              <th className="py-1.5 px-1 text-right">W</th>
              <th className="py-1.5 pl-1 text-right">Econ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {summary.bowlers.map((bo) => (
              <tr key={bo.name}>
                <td className="py-2 pr-2">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer && onSelectPlayer({ name: bo.name, team: summary.bowlingTeam })}
                    className="text-left text-white font-semibold hover:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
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
          onSelectPlayer={onSelectPlayer}
        />
      )}
      <InningsCard
        label="Innings 1"
        summary={scorecard.innings1Summary}
        onSelectPlayer={onSelectPlayer}
      />
    </div>
  );
}
