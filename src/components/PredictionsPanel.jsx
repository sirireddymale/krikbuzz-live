import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

const BUCKETS = ['0-5', '6-10', '11+'];

function slotKey(slot) {
  return `${slot.isNextMatch ? 'next' : 'cur'}-${slot.innings}-${slot.over}`;
}

export default function PredictionsPanel({
  matchId,
  scorecard,
  user,
  token,
  leaderboard,
  leaderboardVersion = 0,
  onLeaderboardRefresh,
  onRequireLogin,
}) {
  const slots = scorecard.overSlots || [];
  const nextOpen = scorecard.nextOpenOver;

  const [selectedKey, setSelectedKey] = useState(nextOpen ? slotKey(nextOpen) : 'cur-1-1');
  const [bucket, setBucket] = useState('6-10');
  const [myPredictions, setMyPredictions] = useState([]);
  const [nextMatchPredictions, setNextMatchPredictions] = useState([]);
  const [pastPredictions, setPastPredictions] = useState([]);
  const [serverTotalPoints, setServerTotalPoints] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  // Always auto-select the FIRST open over whenever the selected slot is missing or locked
  useEffect(() => {
    const selectedSlot = slots.find((s) => slotKey(s) === selectedKey);
    if ((!selectedSlot || selectedSlot.locked) && nextOpen) {
      setSelectedKey(slotKey(nextOpen));
    }
  }, [selectedKey, scorecard.innings, scorecard.over, scorecard.loopNumber, scorecard.matchEnded, slots.length]);

  async function loadMyPredictions() {
    if (!user || !token) {
      setMyPredictions([]);
      setNextMatchPredictions([]);
      setPastPredictions([]);
      setServerTotalPoints(0);
      return;
    }
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions/me`, { token });
      setMyPredictions(data.predictions || []);
      setNextMatchPredictions(data.nextMatchPredictions || []);
      setPastPredictions(data.pastPredictions || []);
      if (typeof data.totalPoints === 'number') {
        setServerTotalPoints(data.totalPoints);
      } else if (data.stats && typeof data.stats.points === 'number') {
        setServerTotalPoints(data.stats.points);
      }
    } catch {
      // ignore quietly
    }
  }

  // Reload from server whenever user/token changes, an over/innings/loop changes,
  // or a live WebSocket leaderboard update arrives right after an over is scored.
  useEffect(() => {
    loadMyPredictions();
  }, [
    user,
    token,
    scorecard.loopNumber,
    scorecard.innings,
    scorecard.over,
    scorecard.matchEnded,
    leaderboardVersion,
  ]);

  const activeSlot =
    slots.find((s) => slotKey(s) === selectedKey && !s.locked) || nextOpen;

  const isNextMatchSelected = Boolean(activeSlot?.isNextMatch);
  const selectedInnings = activeSlot?.innings || 1;
  const selectedOver = activeSlot?.over || 1;

  const isSlotPicked = (slot) => {
    const list = slot.isNextMatch ? nextMatchPredictions : myPredictions;
    return list.some((p) => p.innings === slot.innings && p.over === slot.over);
  };

  const isPicked = activeSlot ? isSlotPicked(activeSlot) : false;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!activeSlot || activeSlot.locked || isPicked) return;

    setSubmitting(true);
    setError('');
    setStatusMsg('');
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: { innings: Number(selectedInnings), over: Number(selectedOver), bucket },
      });
      // Always build the confirmation message from the SAVED server prediction
      const saved = data.prediction;
      const savedInn = saved?.innings ?? selectedInnings;
      const savedOver = saved?.over ?? selectedOver;
      const savedBucket = saved?.bucket ?? bucket;
      const label = data.isNextMatch
        ? `Next match · Innings ${savedInn}, Over ${savedOver}`
        : `Innings ${savedInn}, Over ${savedOver}`;
      setStatusMsg(`Saved! Predicted ${savedBucket} runs for ${label}.`);
      await loadMyPredictions();
      if (onLeaderboardRefresh) onLeaderboardRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const allMyPicks = [
    ...nextMatchPredictions.map((p) => ({ ...p, tag: 'Next Match' })),
    ...myPredictions.map((p) => ({ ...p, tag: 'Current' })),
    ...pastPredictions.map((p) => ({ ...p, tag: 'Past' })),
  ];

  // Always match the exact server-computed total (same source as Leaderboard & Profile)
  const myTotalPoints = serverTotalPoints;

  return (
    <div className="space-y-4">
      <section
        aria-label="Predict next over runs"
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4"
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-white">Predict Runs in an Upcoming Over</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              10 pts exact • 3 pts next bucket • Locks when the over starts.
            </p>
          </div>
          <span
            role="status"
            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full border ${
              isPicked
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            }`}
          >
            {isPicked ? 'PICKED' : 'OPEN'}
          </span>
        </div>

        {/* Visual over chips showing exact OPEN / LOCKED / PICKED state */}
        <div className="mt-3">
          <p className="text-xs text-slate-300 mb-1.5">Choose an open over:</p>
          <div className="grid grid-cols-3 gap-1.5">
            {slots.map((slot) => {
              const key = slotKey(slot);
              const active = activeSlot && slotKey(activeSlot) === key;
              const picked = !slot.locked && isSlotPicked(slot);
              const statusText = slot.locked ? 'Locked' : picked ? 'Picked' : 'Open';
              return (
                <button
                  key={key}
                  type="button"
                  disabled={slot.locked}
                  onClick={() => {
                    setSelectedKey(key);
                    setError('');
                    setStatusMsg('');
                  }}
                  aria-pressed={active}
                  className={`rounded-lg px-2 py-2 text-left border text-xs transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                    slot.isNextMatch ? 'col-span-3' : ''
                  } ${
                    active
                      ? 'bg-emerald-600/25 border-emerald-500 text-white'
                      : slot.locked
                      ? 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed opacity-70'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <div className="font-semibold">
                    {slot.isNextMatch
                      ? `Next Match · Inn ${slot.innings} · Ov ${slot.over}`
                      : `Inn ${slot.innings} · Ov ${slot.over}`}
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 font-medium ${
                      slot.locked
                        ? 'text-rose-400/80'
                        : picked
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {statusText}
                  </div>
                </button>
              );
            })}
          </div>
          {isNextMatchSelected && (
            <p className="text-xs text-emerald-300 mt-2">
              Current match is in its last over — next match&apos;s Innings 1, Over 1 is open!
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <fieldset>
            <legend className="text-xs text-slate-300 mb-1.5">
              Runs Bucket for{' '}
              {isNextMatchSelected
                ? `Next Match · Innings ${selectedInnings}, Over ${selectedOver}`
                : `Innings ${selectedInnings}, Over ${selectedOver}`}
            </legend>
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
            disabled={submitting || (user && isPicked)}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {!user
              ? 'Log in to Predict'
              : isPicked
              ? 'Already picked this over'
              : submitting
              ? 'Submitting...'
              : `Submit Pick (${bucket} runs)`}
          </button>
        </form>

        {user && (
          <div className="mt-4 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-300 uppercase">
                Your Picks & Points
              </h3>
              <span className="text-xs font-bold text-emerald-400 tabular-nums">
                Total: {myTotalPoints} pts
              </span>
            </div>
            {allMyPicks.length === 0 ? (
              <p className="text-xs text-slate-400">
                No predictions yet. Pick an open over above!
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {allMyPicks.slice(0, 12).map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/60 px-3 py-2"
                  >
                    <span>
                      <span className={p.tag === 'Past' ? 'text-slate-400' : 'text-white'}>
                        {p.tag} · Inn {p.innings}, Ov {p.over}:
                      </span>{' '}
                      <strong className="text-white">{p.bucket}</strong>
                    </span>
                    {p.scored ? (
                      <span
                        className={
                          p.points > 0 ? 'text-emerald-400 font-semibold shrink-0' : 'text-slate-400 shrink-0'
                        }
                      >
                        {p.actualRuns} ({p.actualBucket}) · +{p.points} pts
                      </span>
                    ) : (
                      <span className="text-amber-300 shrink-0">Pending</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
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
