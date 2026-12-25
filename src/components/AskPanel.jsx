import React, { useState } from 'react';
import { apiRequest } from '../api.js';

const SUGGESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who is the top bowler?',
  'How many boundaries so far?',
  'What happened on the last ball?',
];

export default function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);

  async function submitQuestion(qText) {
    const clean = qText.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: clean },
      });
      setHistory((prev) => [{ question: clean, ...data }, ...prev].slice(0, 8));
      setQuestion('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Ask the match" className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-white">Ask the Match</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          AI picks a verified stat query; the server calculates every number from stored balls.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => submitQuestion(s)}
            className="text-xs rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1 text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          aria-label="Ask a question about the match"
          type="text"
          maxLength={200}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, extras..."
          className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2 text-sm font-semibold text-white shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          {loading ? '...' : 'Ask'}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {history.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-4">
          Try a question above or ask anything about the live match.
        </p>
      ) : (
        <ul className="space-y-2">
          {history.map((item, idx) => (
            <li
              key={`${item.question}-${idx}`}
              className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 text-sm"
            >
              <p className="text-xs text-slate-400">Q: {item.question}</p>
              <p className="text-slate-100 mt-1">{item.answer}</p>
              <p className="text-[11px] mt-1.5 text-emerald-400">
                {item.grounded
                  ? `Verified query: ${item.queryId}`
                  : 'Safely refused (not in stored match data)'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
