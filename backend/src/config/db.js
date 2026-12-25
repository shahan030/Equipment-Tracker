const mongoose = require('mongoose');
const config = require('./env');

// Block `$` operators coming from user input (query injection).
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

const connection = mongoose.connection;
connection.on('connected', () => console.log(`[db] Connected: ${connection.name}`));
connection.on('disconnected', () => console.warn('[db] Disconnected'));
connection.on('error', (err) => console.error('[db] Error:', err.message));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mongoose reconnects after a lost connection, but not if the first connect fails,
// so the first connect is retried here.
async function connectDB() {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
      return connection;
    } catch (err) {
      const delay = Math.min(1000 * 2 ** (attempt - 1), 15_000);
      console.error(`[db] Connect attempt ${attempt} failed (${err.message}); retrying in ${delay / 1000}s`);
      await wait(delay);
    }
  }
}

module.exports = connectDB;
