import React, { useEffect, useMemo, useRef, useState } from 'react';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import AskPanel from './components/AskPanel.jsx';
import AuthModal from './components/AuthModal.jsx';
import { computeClientScorecard } from './scorecard.js';
import { apiRequest, clearAuth, getSavedToken, getSavedUser } from './api.js';

const MATCH_ID = 'demo';
const CACHE_KEY = 'krikbuzz_offline_balls';

function loadCachedBalls() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

const TABS = [
  { id: 'feed', label: 'Feed' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

export default function App() {
  const cached = useMemo(() => loadCachedBalls(), []);
  const [balls, setBalls] = useState(cached);
  const [matchTitle, setMatchTitle] = useState('India vs Australia — Live Demo');
  const [oversPerInnings, setOversPerInnings] = useState(3);
  const [loading, setLoading] = useState(cached.length === 0);
  const [error, setError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [activeTab, setActiveTab] = useState('feed');

  const [user, setUser] = useState(() => getSavedUser());
  const [token, setToken] = useState(() => getSavedToken());
  const [showAuth, setShowAuth] = useState(false);

  const [leaderboard, setLeaderboard] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [simNote, setSimNote] = useState('');

  const lastSeqRef = useRef(cached.length ? cached[cached.length - 1].seq : 0);
  const seenSeqsRef = useRef(new Set(cached.map((b) => b.seq)));

  function addBall(ball) {
    if (!ball || typeof ball.seq !== 'number') return;
    if (seenSeqsRef.current.has(ball.seq)) return;
    seenSeqsRef.current.add(ball.seq);
    if (ball.seq > lastSeqRef.current) {
      lastSeqRef.current = ball.seq;
    }
    setBalls((prev) => {
      const next = [...prev, ball].sort((a, b) => a.seq - b.seq).slice(-200);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(next.slice(-60)));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  function updateCommentary(seq, commentary, commentarySource = null) {
    setBalls((prev) =>
      prev.map((b) =>
        b.seq === seq
          ? { ...b, commentary, commentarySource: commentarySource ?? b.commentarySource }
          : b
      )
    );
  }

  async function refreshLeaderboard() {
    try {
      const data = await apiRequest(`/api/matches/${MATCH_ID}/leaderboard`);
      setLeaderboard(data.leaderboard || []);
    } catch {
      // ignore offline
    }
  }

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [matchesData, lbData, chatData, summaryData] = await Promise.all([
          apiRequest('/api/matches'),
          apiRequest(`/api/matches/${MATCH_ID}/leaderboard`),
          apiRequest(`/api/matches/${MATCH_ID}/chat`),
          apiRequest(`/api/matches/${MATCH_ID}/summary`),
        ]);
        if (!active) return;
        const demo = matchesData.matches?.find((m) => m.id === MATCH_ID);
        if (demo) {
          setMatchTitle(demo.title);
          if (demo.oversPerInnings) setOversPerInnings(demo.oversPerInnings);
        }
        setLeaderboard(lbData.leaderboard || []);
        setChatMessages(chatData.messages || []);
        if (summaryData.summary) setInningsSummary(summaryData.summary);
        setError('');
      } catch (err) {
        if (active && balls.length === 0) {
          setError(err.message);
        }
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
            updateCommentary(msg.seq, msg.commentary, msg.source);
          } else if (msg.type === 'leaderboard') {
            setLeaderboard(msg.leaderboard || []);
          } else if (msg.type === 'chat' && msg.message) {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-60);
            });
          } else if (msg.type === 'summary') {
            setInningsSummary(msg);
          }
        } catch {
          // ignore malformed frames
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

  async function handleAdminSimulate() {
    setSimNote('');
    try {
      const data = await apiRequest(`/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        token,
      });
      if (data.ball) {
        addBall(data.ball);
        setSimNote(`Simulated ball #${data.ball.seq}`);
      }
    } catch (err) {
      setSimNote(err.message);
    }
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
    setToken('');
  }

  const scorecard = useMemo(
    () => computeClientScorecard(balls, oversPerInnings),
    [balls, oversPerInnings]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-8">
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-8 w-8 rounded-lg bg-emerald-600 inline-flex items-center justify-center font-black text-white shrink-0">
              K
            </span>
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              Krikbuzz Live
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <>
                <span className="text-xs text-slate-300 hidden sm:inline">
                  {user.name}{' '}
                  <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 font-semibold">
                    {user.role}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  Log out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuth(true)}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                Log in / Sign up
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-4 space-y-4">
        <Scoreboard
          scorecard={scorecard}
          matchTitle={matchTitle}
          connectionStatus={connectionStatus}
          isOffline={isOffline}
        />

        {user?.role === 'admin' && (
          <div className="rounded-xl bg-slate-900 border border-emerald-500/30 p-3 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-emerald-300 font-medium">
              Admin Controls {simNote ? `• ${simNote}` : ''}
            </span>
            <button
              type="button"
              onClick={handleAdminSimulate}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              Simulate Next Ball
            </button>
          </div>
        )}

        {inningsSummary && (
          <section
            aria-label="Previous innings summary"
            className="rounded-xl bg-slate-900 border border-amber-500/30"
          >
            <button
              type="button"
              aria-expanded={summaryOpen}
              aria-controls="prev-innings-summary-body"
              onClick={() => setSummaryOpen((o) => !o)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-amber-300 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded-xl"
            >
              <span className="truncate">
                Previous Innings Summary (Innings {inningsSummary.innings}
                {inningsSummary.battingTeam ? ` · ${inningsSummary.battingTeam}` : ''})
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                  {inningsSummary.source === 'ai' ? 'AI' : 'Auto'}
                </span>
                <span className={summaryOpen ? 'rotate-180 transition-transform' : 'transition-transform'}>
                  ▾
                </span>
              </span>
            </button>
            {summaryOpen && (
              <div
                id="prev-innings-summary-body"
                className="px-3.5 pb-3 pt-1 border-t border-slate-800/80"
              >
                <p className="text-xs text-white font-medium">{inningsSummary.summary}</p>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-300 list-disc list-inside">
                  {(inningsSummary.highlights || []).map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <div
          role="tablist"
          aria-label="Match sections"
          className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-900 border border-slate-800 p-1"
        >
          {TABS.map((tab, idx) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const nextIdx =
                    e.key === 'ArrowRight'
                      ? (idx + 1) % TABS.length
                      : (idx - 1 + TABS.length) % TABS.length;
                  const nextTab = TABS[nextIdx];
                  setActiveTab(nextTab.id);
                  document.getElementById(`tab-${nextTab.id}`)?.focus();
                }
              }}
              className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                activeTab === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
        >
          {activeTab === 'feed' && (
            <BallFeed balls={balls} loading={loading} error={error} />
          )}

          {activeTab === 'predict' && (
            <PredictionsPanel
              matchId={MATCH_ID}
              scorecard={scorecard}
              user={user}
              token={token}
              leaderboard={leaderboard}
              onLeaderboardRefresh={refreshLeaderboard}
              onRequireLogin={() => setShowAuth(true)}
            />
          )}

          {activeTab === 'chat' && (
            <ChatPanel
              matchId={MATCH_ID}
              messages={chatMessages}
              user={user}
              token={token}
              onRequireLogin={() => setShowAuth(true)}
            />
          )}

          {activeTab === 'ask' && <AskPanel matchId={MATCH_ID} />}
        </div>
      </main>

      {showAuth && (
        <AuthModal
          onClose={() => setShowAuth(false)}
          onSuccess={(newUser, newToken) => {
            setUser(newUser);
            setToken(newToken);
          }}
        />
      )}
    </div>
  );
}
