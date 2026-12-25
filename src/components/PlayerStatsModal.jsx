import React from 'react';

export default function PlayerStatsModal({ player, scorecard, onClose }) {
  if (!player) return null;

  const findBatter = (sum) => sum?.batters?.find((b) => b.name === player.name) || null;
  const findBowler = (sum) => sum?.bowlers?.find((b) => b.name === player.name) || null;

  const bat = findBatter(scorecard.innings1Summary) || findBatter(scorecard.innings2Summary);
  const bowl = findBowler(scorecard.innings1Summary) || findBowler(scorecard.innings2Summary);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase font-semibold text-emerald-400">
              {player.team || 'Live Player Stats'}
            </p>
            <h2 id="player-modal-title" className="text-lg font-bold text-white">
              {player.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player stats"
            className="text-slate-400 hover:text-white px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            ✕
          </button>
        </div>

        {bat && (
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase text-slate-400">Batting</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] text-slate-400">Runs</p>
                <p className="text-lg font-extrabold text-white tabular-nums">{bat.runs}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Balls</p>
                <p className="text-lg font-bold text-slate-200 tabular-nums">{bat.balls}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">SR</p>
                <p className="text-lg font-bold text-emerald-300 tabular-nums">{bat.sr.toFixed(1)}</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 text-center">
              {bat.fours} four(s) • {bat.sixes} six(es) • {bat.dismissal}
            </p>
          </div>
        )}

        {bowl && (
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase text-slate-400">Bowling</h3>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div>
                <p className="text-[10px] text-slate-400">Overs</p>
                <p className="text-base font-bold text-white tabular-nums">{bowl.overs}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Runs</p>
                <p className="text-base font-bold text-slate-200 tabular-nums">{bowl.runsConceded}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Wkts</p>
                <p className="text-base font-extrabold text-rose-400 tabular-nums">{bowl.wickets}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">Econ</p>
                <p className="text-base font-bold text-emerald-300 tabular-nums">{bowl.econ.toFixed(2)}</p>
              </div>
            </div>
          </div>
        )}

        {!bat && !bowl && (
          <p className="text-xs text-slate-400 text-center py-2">
            No live stats recorded for this player in the current match yet.
          </p>
        )}
      </div>
    </div>
  );
}
