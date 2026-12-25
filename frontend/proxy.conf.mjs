// Dev server proxy: /api and /socket.io go to the backend (BACKEND_URL in Docker).
const target = process.env.BACKEND_URL || 'http://localhost:4000';

export default {
  '/api': { target, secure: false, changeOrigin: true },
  '/socket.io': { target, secure: false, changeOrigin: true, ws: true },
};
