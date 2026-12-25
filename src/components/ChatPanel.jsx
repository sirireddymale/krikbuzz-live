import React, { useState } from 'react';
import { apiRequest } from '../api.js';

const QUICK_REACTIONS = ['🔥', '6️⃣', '4️⃣', '👏', '😱', '🏏'];

export default function ChatPanel({ matchId, messages, user, token, onRequireLogin }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function sendChatText(rawText) {
    if (!user) {
      onRequireLogin();
      return;
    }
    const clean = rawText.trim();
    if (!clean) return;

    setSending(true);
    setError('');
    try {
      await apiRequest(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: clean },
      });
      setText('');
    } catch (err) {
      if (err.status === 429) {
        setError(`Slow down! ${err.message}`);
      } else if (err.status === 422) {
        setError(`Blocked by moderation: ${err.data?.reason || 'Keep chat respectful.'}`);
      } else {
        setError(err.message);
      }
    } finally {
      setSending(false);
    }
  }

  function handleSend(e) {
    e.preventDefault();
    sendChatText(text);
  }

  return (
    <section aria-label="Fan chat" className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-white">Live Fan Chat</h2>
        <span className="text-[11px] text-slate-400">Max 5 msgs / 10s • AI moderated</span>
      </div>

      <div className="h-64 overflow-y-auto space-y-2 rounded-xl bg-slate-950/60 border border-slate-800 p-3">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-400 text-center mt-16">
            No chat messages yet. Say hi to fellow fans!
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-sm">
              <span className="font-semibold text-emerald-400 mr-1.5">{m.userName}:</span>
              <span className="text-slate-200 break-words">{m.text}</span>
            </div>
          ))
        )}
      </div>

      {/* Quick reactions use the EXACT same chat endpoint & rate limit (5 / 10s) */}
      <div className="mt-2.5 flex items-center gap-1.5 flex-wrap" aria-label="Quick reactions">
        <span className="text-[11px] text-slate-400 mr-1">React:</span>
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            disabled={sending}
            onClick={() => sendChatText(emoji)}
            aria-label={`Send reaction ${emoji}`}
            className="rounded-full bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 px-2.5 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {emoji}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <form onSubmit={handleSend} className="mt-3 flex gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          aria-label="Chat message"
          type="text"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team...' : 'Log in to chat'}
          className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={sending}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2 text-sm font-semibold text-white shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          {sending ? '...' : 'Send'}
        </button>
      </form>
    </section>
  );
}
