import { WebSocketServer, WebSocket } from 'ws';

const MAX_REPLAY_BALLS = 200;
const MAX_CLIENT_BUFFER = 200;
const HEARTBEAT_INTERVAL_MS = 30000;

// WebSocket hub mounted at /ws?matchId=<id>&since=<seq>
// Guarantees no gaps and no duplicates during replay by buffering live balls
// until the missed-balls database read finishes, with bounded memory and heartbeat cleanup.
export function createWsHub({ server, store }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map(); // matchId -> Set<clientState>

  function getRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    return rooms.get(matchId);
  }

  function removeClient(client) {
    const room = rooms.get(client.matchId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) rooms.delete(client.matchId);
    client.buffer = null;
  }

  function safeSend(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function sendBallToClient(client, ballMsg) {
    if (ballMsg.seq <= client.lastSentSeq) return;
    client.lastSentSeq = ballMsg.seq;
    safeSend(client.ws, ballMsg);
  }

  // Terminate dead/half-open connections so rooms never leak disconnected clients
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          removeClient(client);
          try {
            client.ws.terminate();
          } catch {}
          continue;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          removeClient(client);
        }
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  if (heartbeat.unref) heartbeat.unref();

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const rawSince = Number(url.searchParams.get('since'));
    const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

    const client = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    const room = getRoom(matchId);
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => removeClient(client));
    ws.on('error', () => removeClient(client));

    try {
      const missedBalls = await store.getBallsSince(matchId, since, MAX_REPLAY_BALLS);

      // 1. Send missed balls (or latest window when since=0) in ascending order
      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) break;
        sendBallToClient(client, { type: 'ball', ...ball });
      }

      // 2. Drain any live messages that arrived while reading the DB
      if (Array.isArray(client.buffer) && ws.readyState === WebSocket.OPEN) {
        for (const msg of client.buffer) {
          if (msg.type === 'ball') {
            sendBallToClient(client, msg);
          } else {
            safeSend(client.ws, msg);
          }
        }
      }
    } catch {
      safeSend(ws, { type: 'error', message: 'Failed to replay missed balls' });
    } finally {
      client.buffer = null;
      client.replaying = false;
    }
  });

  function broadcast(matchId, payload) {
    const room = rooms.get(matchId);
    if (!room) return;

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN && client.ws.readyState !== WebSocket.CONNECTING) {
        removeClient(client);
        continue;
      }
      if (client.replaying && Array.isArray(client.buffer)) {
        if (client.buffer.length >= MAX_CLIENT_BUFFER) {
          client.buffer.shift();
        }
        client.buffer.push(payload);
      } else if (payload.type === 'ball') {
        sendBallToClient(client, payload);
      } else {
        safeSend(client.ws, payload);
      }
    }
  }

  function broadcastBall(matchId, ball) {
    broadcast(matchId, { type: 'ball', ...ball });
  }

  function getWatcherCount(matchId) {
    const room = rooms.get(matchId);
    return room ? room.size : 0;
  }

  function close() {
    clearInterval(heartbeat);
    wss.close();
  }

  return { wss, broadcast, broadcastBall, getWatcherCount, close };
}
