import { WebSocketServer, WebSocket } from 'ws';

const REPLAY_BATCH_SIZE = 100;
const MAX_CLIENT_BUFFER = 500;
const HIGH_WATER_MARK_BYTES = 128 * 1024;
const LOW_WATER_MARK_BYTES = 32 * 1024;
const HEARTBEAT_INTERVAL_MS = 30000;

function yieldLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function waitForBackpressure(ws) {
  while (ws.readyState === WebSocket.OPEN && ws.bufferedAmount > HIGH_WATER_MARK_BYTES) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (ws.bufferedAmount <= LOW_WATER_MARK_BYTES) break;
  }
}

// WebSocket hub mounted at /ws?matchId=<id>&since=<seq>
// Streams ALL stored balls after `since` in small cursor batches with backpressure,
// buffers live messages until replay finishes, and skips any seq <= lastSentSeq
// so memory stays flat with ZERO gaps and ZERO duplicates (even for since=0).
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

  async function streamReplayFrom(client, startSince) {
    const { ws, matchId } = client;
    if (store.iterateBallsSince) {
      for await (const batch of store.iterateBallsSince(matchId, startSince, REPLAY_BATCH_SIZE)) {
        if (ws.readyState !== WebSocket.OPEN) return;
        for (const ball of batch) {
          if (ws.readyState !== WebSocket.OPEN) return;
          sendBallToClient(client, { type: 'ball', ...ball });
        }
        if (ws.bufferedAmount > HIGH_WATER_MARK_BYTES) {
          await waitForBackpressure(ws);
        } else {
          await yieldLoop();
        }
      }
    } else {
      const missedBalls = await store.getBallsSince(matchId, startSince);
      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) return;
        sendBallToClient(client, { type: 'ball', ...ball });
        if (ws.bufferedAmount > HIGH_WATER_MARK_BYTES) {
          await waitForBackpressure(ws);
        }
      }
    }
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
      bufferOverflowed: false,
    };

    const room = getRoom(matchId);
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });
    ws.on('close', () => removeClient(client));
    ws.on('error', () => removeClient(client));

    try {
      // 1. Stream ALL missed balls (or all stored balls for since=0) in small batches
      await streamReplayFrom(client, since);

      // 2. If buffer overflowed during a long replay, run a tiny tail pass to ensure ZERO gaps
      while (client.bufferOverflowed && ws.readyState === WebSocket.OPEN) {
        client.bufferOverflowed = false;
        if (Array.isArray(client.buffer)) client.buffer = [];
        await streamReplayFrom(client, client.lastSentSeq);
      }

      // 3. Drain any live messages that arrived while replaying (skipping duplicates)
      if (Array.isArray(client.buffer) && ws.readyState === WebSocket.OPEN) {
        for (const msg of client.buffer) {
          if (ws.readyState !== WebSocket.OPEN) break;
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
          client.bufferOverflowed = true;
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
