import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

export default function AdminPanel({ matchId, token, onBallSimulated }) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadOverview() {
    setError('');
    try {
      const data = await apiRequest(`/api/admin/overview?matchId=${matchId}`, { token });
      setOverview(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, [matchId, token]);

  async function simulate(customBody = null, label = 'Next scripted ball') {
    setBusy(true);
    setActionMsg('');
    setError('');
    try {
      const data = await apiRequest(`/api/matches/${matchId}/simulate`, {
        method: 'POST',
        token,
        body: customBody || {},
      });
      if (data.ball && onBallSimulated) {
        onBallSimulated(data.ball);
      }
      setActionMsg(`${label} simulated (seq #${data.ball?.seq || '?'})`);
      await loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-6 text-center text-sm text-slate-400">
        Loading admin overview...
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div
        role="alert"
        className="rounded-xl bg-rose-950/40 border border-rose-500/30 p-4 text-sm text-rose-200"
      >
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-slate-900 border border-emerald-500/30 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Admin Console</h2>
          <button
            type="button"
            onClick={loadOverview}
            className="text-xs text-emerald-400 hover:underline focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
          >
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Users</p>
            <p className="text-xl font-bold text-white tabular-nums">{overview.counts.users}</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Balls Stored</p>
            <p className="text-xl font-bold text-white tabular-nums">{overview.counts.balls}</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Predictions</p>
            <p className="text-xl font-bold text-white tabular-nums">{overview.counts.predictions}</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Chat Messages</p>
            <p className="text-xl font-bold text-white tabular-nums">{overview.counts.chatMessages}</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Live Watchers</p>
            <p className="text-xl font-bold text-emerald-400 tabular-nums">{overview.watchers}</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">Groq Status</p>
            <p className={`text-sm font-bold mt-1 ${overview.groqQuotaPaused ? 'text-amber-300' : 'text-emerald-400'}`}>
              {overview.groqQuotaPaused ? 'Quota Paused' : 'Ready'}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Manual Ball Simulator</h3>
        <p className="text-xs text-slate-400">
          Verified on the server (401 without token, 403 for fan role).
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => simulate(null, 'Next ball')}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400 col-span-2 sm:col-span-3"
          >
            Simulate Next Scripted Ball
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              simulate({ runs: 4, batterRuns: 4, extras: 0, extraType: null, isWicket: false, description: 'Admin test FOUR!' }, 'FOUR')
            }
            className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Hit FOUR
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              simulate({ runs: 6, batterRuns: 6, extras: 0, extraType: null, isWicket: false, description: 'Admin test SIX!' }, 'SIX')
            }
            className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-violet-500/30 px-3 py-2 text-xs font-semibold text-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-400"
          >
            Hit SIX
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              simulate({ runs: 0, batterRuns: 0, extras: 0, extraType: null, isWicket: true, wicketKind: 'bowled', description: 'Admin test WICKET!' }, 'WICKET')
            }
            className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-300 col-span-2 sm:col-span-1 focus:outline-none focus:ring-2 focus:ring-rose-400"
          >
            Bowl WICKET
          </button>
        </div>

        {actionMsg && (
          <p role="status" className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-lg px-3 py-2">
            {actionMsg}
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
