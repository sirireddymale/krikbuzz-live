import { WebSocketServer, WebSocket } from 'ws';

// WebSocket hub mounted at /ws?matchId=<id>&since=<seq>
// Guarantees no gaps and no duplicates during replay by buffering live balls
// until the missed-balls database read finishes.
export function createWsHub({ server, store }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map(); // matchId -> Set<clientState>

  function getRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    return rooms.get(matchId);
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

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const rawSince = Number(url.searchParams.get('since'));
    const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

    const client = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    const room = getRoom(matchId);
    room.add(client);

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    try {
      const missedBalls = await store.getBallsSince(matchId, since);

      // 1. Send all missed balls in order
      for (const ball of missedBalls) {
        sendBallToClient(client, { type: 'ball', ...ball });
      }

      // 2. Drain any live messages that arrived while reading the DB
      for (const msg of client.buffer) {
        if (msg.type === 'ball') {
          sendBallToClient(client, msg);
        } else {
          safeSend(client.ws, msg);
        }
      }
      client.buffer = [];
      client.replaying = false;
    } catch {
      safeSend(ws, { type: 'error', message: 'Failed to replay missed balls' });
      client.replaying = false;
    }
  });

  function broadcast(matchId, payload) {
    const room = rooms.get(matchId);
    if (!room) return;

    for (const client of room) {
      if (client.replaying) {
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
    wss.close();
  }

  return { wss, broadcast, broadcastBall, getWatcherCount, close };
}
