import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function PredictionsPanel({
  matchId,
  scorecard,
  user,
  token,
  leaderboard,
  onLeaderboardRefresh,
  onRequireLogin,
}) {
  const defaultOver = (scorecard.over || 1) + 1;
  const [innings, setInnings] = useState(scorecard.innings || 1);
  const [over, setOver] = useState(defaultOver);
  const [bucket, setBucket] = useState('6-10');
  const [myPredictions, setMyPredictions] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setInnings(scorecard.innings || 1);
    setOver((scorecard.over || 1) + 1);
  }, [scorecard.innings, scorecard.loopNumber]);

  async function loadMyPredictions() {
    if (!user || !token) {
      setMyPredictions([]);
      return;
    }
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions/me`, { token });
      setMyPredictions(data.predictions || []);
    } catch {
      // ignore quietly
    }
  }

  useEffect(() => {
    loadMyPredictions();
  }, [user, token, scorecard.loopNumber, scorecard.over]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    setSubmitting(true);
    setError('');
    setStatusMsg('');
    try {
      await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: { innings: Number(innings), over: Number(over), bucket },
      });
      setStatusMsg(`Locked in! Predicted ${bucket} runs for Inn ${innings}, Over ${over}.`);
      await loadMyPredictions();
      if (onLeaderboardRefresh) onLeaderboardRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section aria-label="Predict next over runs" className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
        <h2 className="text-sm font-semibold text-white">Predict Runs in an Upcoming Over</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          10 pts for exact bucket • 3 pts for next bucket • Locks as soon as the over starts.
        </p>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pred-innings" className="block text-xs text-slate-300 mb-1">
                Innings
              </label>
              <select
                id="pred-innings"
                value={innings}
                onChange={(e) => setInnings(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value={1}>Innings 1</option>
                <option value={2}>Innings 2</option>
              </select>
            </div>
            <div>
              <label htmlFor="pred-over" className="block text-xs text-slate-300 mb-1">
                Over Number
              </label>
              <input
                id="pred-over"
                type="number"
                min={1}
                max={20}
                value={over}
                onChange={(e) => setOver(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <fieldset>
            <legend className="text-xs text-slate-300 mb-1.5">Runs Bucket</legend>
            <div className="grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBucket(b)}
                  aria-pressed={bucket === b}
                  className={`rounded-lg py-2 text-sm font-bold border transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                    bucket === b
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          {statusMsg && (
            <p role="status" className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-lg px-3 py-2">
              {statusMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {user ? (submitting ? 'Submitting...' : 'Submit Prediction') : 'Log in to Predict'}
          </button>
        </form>

        {user && myPredictions.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-800">
            <h3 className="text-xs font-semibold text-slate-300 uppercase mb-2">
              Your Predictions (Loop #{scorecard.loopNumber})
            </h3>
            <ul className="space-y-1.5 text-xs">
              {myPredictions.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-slate-800/60 px-3 py-2"
                >
                  <span>
                    Inn {p.innings}, Over {p.over}: <strong className="text-white">{p.bucket}</strong>
                  </span>
                  {p.scored ? (
                    <span className={p.points > 0 ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                      Actual {p.actualRuns} ({p.actualBucket}) • +{p.points} pts
                    </span>
                  ) : (
                    <span className="text-amber-300">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section aria-label="Prediction leaderboard" className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
        <h2 className="text-sm font-semibold text-white mb-2.5">Live Leaderboard</h2>
        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
            No predictions scored yet. Predict the next over to appear here!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Fan</th>
                  <th className="py-2 pr-2 text-right">Exact</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {leaderboard.map((row) => (
                  <tr key={row.userId}>
                    <td className="py-2 pr-2 font-semibold text-slate-400">{row.rank}</td>
                    <td className="py-2 pr-2 text-white font-medium">{row.name}</td>
                    <td className="py-2 pr-2 text-right text-slate-300 tabular-nums">{row.correct}</td>
                    <td className="py-2 text-right text-emerald-400 font-bold tabular-nums">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
