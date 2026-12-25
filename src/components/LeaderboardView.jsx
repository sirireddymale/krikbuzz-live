import React from 'react';

export default function LeaderboardView({ leaderboard, currentUserId, onRefresh }) {
  return (
    <section
      aria-label="Global prediction leaderboard"
      className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">Prediction Leaderboard</h2>
          <p className="text-xs text-slate-400">
            Streaks, accuracy, and badges are computed by the server from scored picks.
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Refresh
          </button>
        )}
      </div>

      {leaderboard.length === 0 ? (
        <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-6 text-center text-xs text-slate-400">
          No predictions scored yet. Go to Live → Predict to make your first pick!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Fan</th>
                <th className="py-2 px-1 text-right">Streak</th>
                <th className="py-2 px-1 text-right">Acc</th>
                <th className="py-2 pl-1 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {leaderboard.map((row) => {
                const isMe = currentUserId && row.userId === currentUserId;
                return (
                  <tr
                    key={row.userId}
                    className={isMe ? 'bg-emerald-950/30' : ''}
                  >
                    <td className="py-2.5 pr-2 font-bold text-slate-400 tabular-nums">
                      {row.rank}
                    </td>
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-white">
                        {row.name}
                        {isMe && (
                          <span className="ml-1.5 text-[10px] uppercase text-emerald-400 font-bold">
                            You
                          </span>
                        )}
                      </div>
                      {row.badges?.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {row.badges.map((b) => (
                            <span
                              key={b.id}
                              className="text-[10px] rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25 px-1.5 py-0.25"
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-1 text-right text-amber-300 font-semibold tabular-nums">
                      {row.currentStreak || 0}
                    </td>
                    <td className="py-2.5 px-1 text-right text-slate-300 tabular-nums">
                      {row.accuracy !== undefined ? `${row.accuracy}%` : '—'}
                    </td>
                    <td className="py-2.5 pl-1 text-right text-emerald-400 font-extrabold tabular-nums">
                      {row.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
