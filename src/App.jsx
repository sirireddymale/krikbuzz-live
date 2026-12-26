import React, { useEffect, useMemo, useRef, useState } from 'react';
import HomeView from './components/HomeView.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import FullScorecard from './components/FullScorecard.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import LeaderboardView from './components/LeaderboardView.jsx';
import ProfileView from './components/ProfileView.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import AskPanel from './components/AskPanel.jsx';
import AuthModal from './components/AuthModal.jsx';
import BigEventBanner from './components/BigEventBanner.jsx';
import RunsPerOverChart from './components/RunsPerOverChart.jsx';
import RunRaceChart from './components/RunRaceChart.jsx';
import KeyMomentsTimeline from './components/KeyMomentsTimeline.jsx';
import PlayerStatsModal from './components/PlayerStatsModal.jsx';
import { computeClientScorecard } from './scorecard.js';
import { apiRequest, clearAuth, getSavedToken, getSavedUser, saveAuth } from './api.js';

const MATCH_ID = 'demo';
const CACHE_KEY = 'krikbuzz_offline_balls';
const ALERTS_KEY = 'krikbuzz_wicket_alerts';

function loadCachedBalls() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

const LIVE_TABS = [
  { id: 'feed', label: 'Feed' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'moments', label: 'Moments' },
  { id: 'charts', label: 'Charts' },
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
  const [wsReady, setWsReady] = useState(cached.length > 0);
  const [error, setError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const [page, setPage] = useState('live');
  const [activeTab, setActiveTab] = useState('feed');

  const [user, setUser] = useState(() => getSavedUser());
  const [token, setToken] = useState(() => getSavedToken());
  const [showAuth, setShowAuth] = useState(false);

  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const [chatMessages, setChatMessages] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const [installPrompt, setInstallPrompt] = useState(null);
  const [alertsOn, setAlertsOn] = useState(() => localStorage.getItem(ALERTS_KEY) === 'true');
  const [bigEvent, setBigEvent] = useState(null);
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  const lastSeqRef = useRef(cached.length ? cached[cached.length - 1].seq : 0);
  const seenSeqsRef = useRef(new Set(cached.map((b) => b.seq)));
  const alertsOnRef = useRef(alertsOn);
  const hasConnectedLiveRef = useRef(false);
  const eventTimerRef = useRef(null);

  useEffect(() => {
    alertsOnRef.current = alertsOn;
  }, [alertsOn]);

  function notifyWicket(ball) {
    if (!alertsOnRef.current) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const title = `WICKET! ${ball.battingTeam} lost ${ball.batter}`;
    const body = `${ball.bowler} struck (${ball.wicketKind || 'out'}) in Over ${ball.over}.`;
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, { body, icon: '/icon-192.svg', tag: `wicket-${ball.seq}` }))
        .catch(() => {
          try { new Notification(title, { body, icon: '/icon-192.svg' }); } catch {}
        });
    } else {
      try { new Notification(title, { body, icon: '/icon-192.svg' }); } catch {}
    }
  }

  function triggerBigEvent(ball) {
    let kind = null;
    if (ball.isWicket) kind = 'W';
    else if (ball.batterRuns === 6) kind = '6';
    else if (ball.batterRuns === 4) kind = '4';
    if (!kind) return;

    setBigEvent({ seq: ball.seq, kind, batter: ball.batter, wicketKind: ball.wicketKind });
    if (eventTimerRef.current) clearTimeout(eventTimerRef.current);
    eventTimerRef.current = setTimeout(() => setBigEvent(null), 2000);
  }

  function addBall(ball, { isLive = false } = {}) {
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
    if (isLive) {
      triggerBigEvent(ball);
      if (ball.isWicket) notifyWicket(ball);
    }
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
      setLeaderboardVersion((v) => v + 1);
    } catch {
      // ignore offline
    }
  }

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onAppInstalled = () => setInstallPrompt(null);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      if (eventTimerRef.current) clearTimeout(eventTimerRef.current);
    };
  }, []);

  async function handleInstallClick() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    setInstallPrompt(null);
  }

  async function handleToggleAlerts() {
    if (alertsOn) {
      setAlertsOn(false);
      localStorage.setItem(ALERTS_KEY, 'false');
      return;
    }
    if (typeof Notification === 'undefined') return;
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    const enabled = perm === 'granted';
    setAlertsOn(enabled);
    localStorage.setItem(ALERTS_KEY, enabled ? 'true' : 'false');
  }

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const [matchesData, scData, lbData, chatData, summaryData] = await Promise.all([
          apiRequest('/api/matches'),
          apiRequest(`/api/matches/${MATCH_ID}/scorecard`),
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
        // Fresh browser visit asks only for the latest ~200 balls;
        // contract endpoints still stream ALL balls after any given `since`.
        if (lastSeqRef.current === 0 && scData?.scorecard?.lastSeq > 200) {
          lastSeqRef.current = scData.scorecard.lastSeq - 200;
        }
        setLeaderboard(lbData.leaderboard || []);
        setChatMessages(chatData.messages || []);
        if (summaryData.summary) setInningsSummary(summaryData.summary);
        setError('');
      } catch (err) {
        if (active && balls.length === 0) setError(err.message);
      } finally {
        if (active) {
          setLoading(false);
          setWsReady(true);
        }
      }

      // If a saved token exists, verify it is still valid; clear stale sessions cleanly
      const savedToken = getSavedToken();
      if (savedToken && active) {
        try {
          const meData = await apiRequest('/api/auth/me', { token: savedToken });
          if (active && meData.user) {
            setUser(meData.user);
            setToken(savedToken);
            saveAuth(savedToken, meData.user);
          }
        } catch (err) {
          if (active && err.status === 401) {
            clearAuth();
            setUser(null);
            setToken('');
          }
        }
      }
    }
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!wsReady) return undefined;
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
        setTimeout(() => {
          hasConnectedLiveRef.current = true;
        }, 1200);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball') {
            addBall(msg, { isLive: hasConnectedLiveRef.current });
          } else if (msg.type === 'commentary') {
            updateCommentary(msg.seq, msg.commentary, msg.source);
          } else if (msg.type === 'leaderboard') {
            setLeaderboard(msg.leaderboard || []);
            setLeaderboardVersion((v) => v + 1);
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
        if (ws && ws.readyState === WebSocket.OPEN) ws.close();
      };
    }

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [wsReady]);

  function handleLogout() {
    clearAuth();
    setUser(null);
    setToken('');
    if (page === 'admin') setPage('home');
  }

  function handleUserUpdate(updatedUser) {
    setUser(updatedUser);
    if (token) saveAuth(token, updatedUser);
  }

  const scorecard = useMemo(
    () => computeClientScorecard(balls, oversPerInnings),
    [balls, oversPerInnings]
  );

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'live', label: 'Live' },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'profile', label: 'Profile' },
    ...(user?.role === 'admin' ? [{ id: 'admin', label: 'Admin' }] : []),
  ];

  function openMatchTab(tabId) {
    setPage('live');
    setActiveTab(tabId);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 sm:pb-8">
      <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPage('home')}
            className="flex items-center gap-2 min-w-0 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded-lg"
          >
            <span className="h-8 w-8 rounded-lg bg-emerald-600 inline-flex items-center justify-center font-black text-white shrink-0">
              K
            </span>
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              Krikbuzz Live
            </h1>
          </button>

          {/* Desktop primary navigation */}
          <nav aria-label="Main navigation" className="hidden sm:flex items-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={page === item.id ? 'page' : undefined}
                onClick={() => setPage(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  page === item.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                Install
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleAlerts}
              aria-pressed={alertsOn}
              aria-label={alertsOn ? 'Turn off wicket alerts' : 'Turn on wicket alerts'}
              className={`rounded-lg border px-2 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                alertsOn
                  ? 'border-emerald-500/50 bg-emerald-600/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {alertsOn ? 'Alerts ON' : 'Alerts OFF'}
            </button>
            {!user && (
              <button
                type="button"
                onClick={() => setShowAuth(true)}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                Log in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-4 space-y-4">
        {page === 'home' && (
          <HomeView
            matchTitle={matchTitle}
            scorecard={scorecard}
            connectionStatus={connectionStatus}
            isOffline={isOffline}
            leaderboard={leaderboard}
            onNavigate={setPage}
            onOpenMatchTab={openMatchTab}
          />
        )}

        {page === 'leaderboard' && (
          <LeaderboardView
            leaderboard={leaderboard}
            currentUserId={user?.id}
            onRefresh={refreshLeaderboard}
          />
        )}

        {page === 'profile' && (
          <ProfileView
            user={user}
            token={token}
            alertsOn={alertsOn}
            onToggleAlerts={handleToggleAlerts}
            onUserUpdate={handleUserUpdate}
            onLogout={handleLogout}
            onRequireLogin={() => setShowAuth(true)}
          />
        )}

        {page === 'admin' && user?.role === 'admin' && (
          <AdminPanel
            matchId={MATCH_ID}
            token={token}
            onBallSimulated={(ball) => addBall(ball, { isLive: true })}
          />
        )}

        {page === 'live' && (
          <>
            <Scoreboard
              scorecard={scorecard}
              matchTitle={matchTitle}
              connectionStatus={connectionStatus}
              isOffline={isOffline}
            />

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
              className="flex flex-wrap gap-1 rounded-xl bg-slate-900 border border-slate-800 p-1"
            >
              {LIVE_TABS.map((tab, idx) => (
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
                          ? (idx + 1) % LIVE_TABS.length
                          : (idx - 1 + LIVE_TABS.length) % LIVE_TABS.length;
                      const nextTab = LIVE_TABS[nextIdx];
                      setActiveTab(nextTab.id);
                      document.getElementById(`tab-${nextTab.id}`)?.focus();
                    }
                  }}
                  className={`flex-1 min-w-fit rounded-lg px-2.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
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

              {activeTab === 'scorecard' && (
                <FullScorecard
                  scorecard={scorecard}
                  onSelectPlayer={setSelectedPlayer}
                />
              )}

              {activeTab === 'moments' && (
                <KeyMomentsTimeline moments={scorecard.keyMoments || []} />
              )}

              {activeTab === 'charts' && (
                <div className="space-y-4">
                  <RunsPerOverChart scorecard={scorecard} />
                  <RunRaceChart scorecard={scorecard} />
                </div>
              )}

              {activeTab === 'predict' && (
                <PredictionsPanel
                  matchId={MATCH_ID}
                  scorecard={scorecard}
                  user={user}
                  token={token}
                  leaderboard={leaderboard}
                  leaderboardVersion={leaderboardVersion}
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
          </>
        )}
      </main>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur border-t border-slate-800"
      >
        <div
          className="grid gap-1 px-2 py-2"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => setPage(item.id)}
              className={`rounded-lg py-1.5 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                page === item.id
                  ? 'bg-emerald-600/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      <BigEventBanner event={bigEvent} />

      <PlayerStatsModal
        player={selectedPlayer}
        scorecard={scorecard}
        onClose={() => setSelectedPlayer(null)}
      />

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
