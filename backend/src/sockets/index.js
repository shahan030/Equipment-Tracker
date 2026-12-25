const { Server } = require('socket.io');
const config = require('../config/env');
const { authenticate } = require('../services/auth.service');
const { setIO } = require('./emitter');
const EVENTS = require('./events');

const MAX_TIMEOUT = 2_147_483_647; // setTimeout limit (~24.8 days)

function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigins, credentials: true },
    maxHttpBufferSize: 1e5,
  });

  // Clients connect with io(url, { auth: { token } }).
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      socket.data.user = await authenticate(token);
      next();
    } catch {
      next(new Error('Invalid or expired session'));
    }
  });

  io.on('connection', (socket) => {
    // Disconnect when the token expires so a stale session stops receiving updates.
    const msLeft = socket.data.user.exp * 1000 - Date.now();
    const expiryTimer = setTimeout(() => {
      socket.emit(EVENTS.SESSION_EXPIRED);
      socket.disconnect(true);
    }, Math.min(Math.max(msLeft, 0), MAX_TIMEOUT));

    socket.on('disconnect', () => clearTimeout(expiryTimer));
  });

  setIO(io);
  return io;
}

module.exports = initSocketServer;
