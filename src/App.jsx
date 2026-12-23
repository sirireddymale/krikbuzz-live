import React, { useEffect, useMemo, useRef, useState } from 'react';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import { computeClientScorecard } from './scorecard.js';
import { apiRequest } from './api.js';

const MATCH_ID = 'demo';

export default function App() {
  const [balls, setBalls] = useState([]);
  const [matchTitle, setMatchTitle] = useState('India vs Australia — Live Demo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('connecting');

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());

  function addBall(ball) {
    if (!ball || typeof ball.seq !== 'number') return;
    if (seenSeqsRef.current.has(ball.seq)) return;
    seenSeqsRef.current.add(ball.seq);
    if (ball.seq > lastSeqRef.current) {
      lastSeqRef.current = ball.seq;
    }
    setBalls((prev) => {
      const next = [...prev, ball].sort((a, b) => a.seq - b.seq);
      return next.slice(-200);
    });
  }

  function updateCommentary(seq, commentary) {
    setBalls((prev) =>
      prev.map((b) => (b.seq === seq ? { ...b, commentary } : b))
    );
  }

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const data = await apiRequest('/api/matches');
        const demo = data.matches?.find((m) => m.id === MATCH_ID);
        if (active && demo) setMatchTitle(demo.title);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let ws = null;
    let reconnectTimer = null;
    let stopped = false;
    let attempt = 0;

    function connect() {
      if (stopped) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${MATCH_ID}&since=${since}`;

      setConnectionStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        attempt = 0;
        setConnectionStatus('live');
        setError('');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball') {
            addBall(msg);
          } else if (msg.type === 'commentary') {
            updateCommentary(msg.seq, msg.commentary);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (stopped) return;
        attempt += 1;
        const delay = Math.min(1000 * 2 ** (attempt - 1), 10000);
        setConnectionStatus('reconnecting');
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
      };
    }

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const scorecard = useMemo(() => computeClientScorecard(balls), [balls]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-emerald-600 inline-flex items-center justify-center font-black text-white">
              K
            </span>
            <h1 className="text-lg font-bold tracking-tight">Krikbuzz Live</h1>
          </div>
          <span className="text-xs text-slate-400">Match ID: {MATCH_ID}</span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-4 space-y-4">
        <Scoreboard
          scorecard={scorecard}
          matchTitle={matchTitle}
          connectionStatus={connectionStatus}
          isOffline={false}
        />

        <div>
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-2.5">
            Live Ball-by-Ball Feed
          </h2>
          <BallFeed balls={balls} loading={loading} error={error} />
        </div>
      </main>
    </div>
  );
}
