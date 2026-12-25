require('dotenv').config({ quiet: true });

const http = require('http');
const mongoose = require('mongoose');
const config = require('./config/env');
const createApp = require('./app');
const connectDB = require('./config/db');
const initSocketServer = require('./sockets');
const { applySchemaValidation } = require('./db/validators');

// The API starts even if MongoDB isn't up yet; /api/health returns 503 until it connects.
connectDB()
  .then(() => applySchemaValidation())
  .then(() => console.log('[db] Validators and indexes ready'))
  .catch((err) => console.error('[db] Could not apply validators:', err.message));

const server = http.createServer(createApp());
const io = initSocketServer(server);

server.listen(config.port, () => {
  console.log(`[server] API on http://localhost:${config.port} (docs: /api/docs)`);
});

function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  io.close();
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
