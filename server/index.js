import http from 'http';
import { config } from './config.js';
import { createApp } from './app.js';

const app = createApp();
const server = http.createServer(app);

server.listen(config.port, () => {
  console.log(`Krikbuzz Live listening on http://localhost:${config.port}`);
});
