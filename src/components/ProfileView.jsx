import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

export default function ProfileView({
  user,
  token,
  alertsOn,
  onToggleAlerts,
  onUserUpdate,
  onLogout,
  onRequireLogin,
}) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savingTeam, setSavingTeam] = useState(false);

  useEffect(() => {
    if (!user || !token) {
      setProfile(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError('');
    apiRequest('/api/auth/profile?matchId=demo', { token })
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, token]);

  async function saveFavouriteTeam(team) {
    setSavingTeam(true);
    setError('');
    try {
      const data = await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: { favouriteTeam: team || null },
      });
      setProfile((prev) => (prev ? { ...prev, user: data.user } : prev));
      if (onUserUpdate) onUserUpdate(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingTeam(false);
    }
  }

  if (!user) {
    return (
      <section className="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-3">
        <h2 className="text-base font-bold text-white">Your Profile</h2>
        <p className="text-xs text-slate-400">
          Log in or sign up to track your prediction rank, accuracy, streaks, badges, and favourite team.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Log in / Sign up
        </button>
      </section>
    );
  }

  const pUser = profile?.user || user;
  const stats = profile?.stats;
  const history = profile?.history || [];

  return (
    <div className="space-y-4">
      <section
        aria-label="Account details"
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white truncate">{pUser.name}</h2>
            <p className="text-xs text-slate-400 truncate">{pUser.email}</p>
          </div>
          <span className="uppercase text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-emerald-400 shrink-0">
            {pUser.role}
          </span>
        </div>

        {loading && (
          <p className="text-xs text-slate-400">Loading profile stats...</p>
        )}
        {error && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-400">Points</p>
              <p className="text-xl font-extrabold text-emerald-400 tabular-nums">{stats.points}</p>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-400">Rank</p>
              <p className="text-xl font-extrabold text-white tabular-nums">
                {profile.rank ? `#${profile.rank}` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-400">Accuracy</p>
              <p className="text-xl font-extrabold text-white tabular-nums">
                {stats.scoredPredictions > 0 ? `${stats.accuracy}%` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-center">
              <p className="text-[11px] text-slate-400">Streak</p>
              <p className="text-xl font-extrabold text-amber-300 tabular-nums">
                {stats.currentStreak}
                <span className="text-[10px] text-slate-400 font-normal ml-1">
                  (best {stats.bestStreak})
                </span>
              </p>
            </div>
          </div>
        )}

        {stats && (
          <div className="pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Badges Earned
            </p>
            {stats.badges.length === 0 ? (
              <p className="text-xs text-slate-400">
                No badges yet — make predictions to earn badges!
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {stats.badges.map((b) => (
                  <span
                    key={b.id}
                    className="text-xs font-semibold rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2.5 py-0.5"
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section
        aria-label="Settings"
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold text-white">Settings</h3>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs text-slate-300">Favourite Team</span>
          <div className="flex gap-1.5">
            {['IND', 'AUS', ''].map((team) => {
              const active = (pUser.favouriteTeam || '') === team;
              return (
                <button
                  key={team || 'none'}
                  type="button"
                  disabled={savingTeam}
                  onClick={() => saveFavouriteTeam(team)}
                  aria-pressed={active}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                    active
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {team || 'None'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-300">Wicket Alerts</span>
          <button
            type="button"
            onClick={onToggleAlerts}
            aria-pressed={alertsOn}
            className={`rounded-lg border px-3 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              alertsOn
                ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            {alertsOn ? 'ON' : 'OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full rounded-lg border border-rose-500/30 bg-rose-950/30 hover:bg-rose-950/50 py-2 text-xs font-semibold text-rose-200 focus:outline-none focus:ring-2 focus:ring-rose-400"
        >
          Log out
        </button>
      </section>

      <section
        aria-label="Prediction history"
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4"
      >
        <h3 className="text-sm font-semibold text-white mb-2">Prediction History</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-400">No predictions made yet.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {history.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/60 px-3 py-2"
              >
                <span>
                  Inn {p.innings}, Ov {p.over}: <strong className="text-white">{p.bucket}</strong>
                </span>
                {p.scored ? (
                  <span
                    className={
                      p.points > 0 ? 'text-emerald-400 font-semibold shrink-0' : 'text-slate-400 shrink-0'
                    }
                  >
                    Actual {p.actualRuns} ({p.actualBucket}) · +{p.points} pts
                  </span>
                ) : (
                  <span className="text-amber-300 shrink-0">Pending</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
