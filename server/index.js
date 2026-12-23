import http from 'http';
import { config } from './config.js';
import { connectDb } from './db.js';
import { createMongoStore } from './storage/mongoStore.js';
import { seedAdminAndMatches } from './services/seed.js';
import { createApp } from './app.js';

async function start() {
  if (!config.mongodbUri) {
    console.error('Missing MONGODB_URI in .env. See .env.example for required variables.');
    process.exit(1);
  }

  await connectDb(config.mongodbUri);

  const store = createMongoStore();
  await seedAdminAndMatches({
    store,
    adminEmail: config.adminEmail,
    adminPassword: config.adminPassword,
    adminName: config.adminName,
  });

  const app = createApp({ store, jwtSecret: config.jwtSecret });
  const server = http.createServer(app);

  server.listen(config.port, () => {
    console.log(`Krikbuzz Live listening on http://localhost:${config.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
