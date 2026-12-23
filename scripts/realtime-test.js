import WebSocket from 'ws';

// Usage:
//   node scripts/realtime-test.js
//   node scripts/realtime-test.js ws://localhost:3000 demo 50
//   node scripts/realtime-test.js wss://your-app.onrender.com demo 50

const rawUrl = process.argv[2] || 'ws://localhost:3000';
const matchId = process.argv[3] || 'demo';
const clientCount = Number(process.argv[4]) || 50;
const timeoutMs = Number(process.argv[5]) || 15000;

const wsBase = rawUrl.replace(/\/$/, '');
const httpBase = wsBase.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');

async function getLatestSeq() {
  const res = await fetch(`${httpBase}/api/matches/${matchId}/scorecard`);
  if (!res.ok) {
    throw new Error(`Could not fetch scorecard (${res.status})`);
  }
  const data = await res.json();
  return data.scorecard?.lastSeq || 0;
}

async function run() {
  const since = await getLatestSeq();
  console.log(`Connecting ${clientCount} WebSocket clients to ${wsBase}/ws?matchId=${matchId}&since=${since}`);

  const sockets = [];
  const firstBallAt = new Map();
  const seenSeqByClient = new Map();
  let duplicates = 0;

  await Promise.all(
    Array.from({ length: clientCount }, (_, idx) => {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(`${wsBase}/ws?matchId=${matchId}&since=${since}`);
        seenSeqByClient.set(idx, new Set());

        const openTimer = setTimeout(() => {
          reject(new Error(`Client ${idx} timed out connecting`));
        }, timeoutMs);

        ws.on('open', () => {
          clearTimeout(openTimer);
          resolve();
        });

        ws.on('message', (data) => {
          const msg = JSON.parse(data.toString());
          if (msg.type !== 'ball') return;

          const seen = seenSeqByClient.get(idx);
          if (seen.has(msg.seq)) {
            duplicates += 1;
            return;
          }
          seen.add(msg.seq);

          if (!firstBallAt.has(idx)) {
            firstBallAt.set(idx, { seq: msg.seq, receivedAt: Date.now() });
          }
        });

        ws.on('error', (err) => {
          clearTimeout(openTimer);
          reject(err);
        });

        sockets.push(ws);
      });
    })
  );

  console.log(`All ${clientCount} clients connected. Waiting for next live ball...`);

  await new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      if (firstBallAt.size === clientCount) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(
          new Error(`Only ${firstBallAt.size}/${clientCount} clients received a ball in ${timeoutMs}ms`)
        );
      }
    }, 50);
  });

  const times = Array.from(firstBallAt.values()).map((v) => v.receivedAt);
  const spreadMs = Math.max(...times) - Math.min(...times);

  for (const ws of sockets) {
    ws.close();
  }

  console.log(`Clients received ball: ${firstBallAt.size}/${clientCount}`);
  console.log(`Delivery spread across all clients: ${spreadMs} ms`);
  console.log(`Duplicate balls seen: ${duplicates}`);

  if (spreadMs > 1000 || duplicates > 0) {
    console.error('FAIL: delivery spread > 1000ms or duplicates detected');
    process.exit(1);
  }

  console.log('PASS: all 50 clients received the ball within 1 second with no duplicates!');
}

run().catch((err) => {
  console.error('Realtime test failed:', err.message);
  process.exit(1);
});
