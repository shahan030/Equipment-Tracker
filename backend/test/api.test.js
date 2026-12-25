/**
 * Integration tests: REST API + Socket.IO fan-out against a real MongoDB.
 * Uses its own database (dropped before and after), so it never touches dev data.
 *
 *   MONGO_URI_TEST=mongodb://localhost:27017/equipment_tracker_test npm test
 */
process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/equipment_tracker_test';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const request = require('supertest');
const { io: ioClient } = require('socket.io-client');

const createApp = require('../src/app');
const initSocketServer = require('../src/sockets');

let server;
let ioServer;
let baseUrl;
let api;
let token;
let user;

const auth = () => ({ Authorization: `Bearer ${token}` });

/** Resolves with the next payload of `event` on `socket` (rejects after 3s). */
function nextEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), 3000);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function connectSocket(authToken) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth: authToken ? { token: authToken } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });
}

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await require('../src/db/validators').applySchemaValidation();
  await mongoose.model('RevokedToken').createIndexes();

  const app = createApp();
  server = http.createServer(app);
  ioServer = initSocketServer(server);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  api = request(baseUrl);
});

after(async () => {
  ioServer?.close();
  await new Promise((resolve) => server?.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('auth', () => {
  test('register validates input', async () => {
    const res = await api.post('/api/auth/register').send({ name: '', email: 'x', password: '1' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errors.map((e) => e.field).sort(), ['email', 'name', 'password']);
  });

  test('register creates an account and returns a JWT', async () => {
    const res = await api
      .post('/api/auth/register')
      .send({ name: 'Jane Doe', email: 'Jane@Example.com', password: 'supersecret1' });
    assert.equal(res.status, 201);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.email, 'jane@example.com');
    assert.equal(res.body.data.user.passwordHash, undefined, 'hash must never be returned');
    token = res.body.data.token;
    user = res.body.data.user;
  });

  test('duplicate email is rejected with 409', async () => {
    const res = await api
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'jane@example.com', password: 'supersecret1' });
    assert.equal(res.status, 409);
  });

  test('login rejects a wrong password with a generic message', async () => {
    const wrong = await api
      .post('/api/auth/login')
      .send({ email: 'jane@example.com', password: 'nope-nope' });
    const unknown = await api
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'nope-nope' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.message, unknown.body.message);
  });

  test('login succeeds and /me returns the user', async () => {
    const res = await api
      .post('/api/auth/login')
      .send({ email: 'jane@example.com', password: 'supersecret1' });
    assert.equal(res.status, 200);
    const me = await api.get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.data._id, user._id);
  });

  test('equipment routes require a valid token', async () => {
    assert.equal((await api.get('/api/equipment')).status, 401);
    const bad = await api.get('/api/equipment').set('Authorization', 'Bearer not-a-jwt');
    assert.equal(bad.status, 401);
  });
});

describe('logout (server-side session end)', () => {
  test('revokes only that token, everywhere, and drops its live sockets', async () => {
    const login = () =>
      api.post('/api/auth/login').send({ email: 'jane@example.com', password: 'supersecret1' });
    const laptop = (await login()).body.data.token;
    const phone = (await login()).body.data.token; // another device = another session
    const bearer = (t) => ({ Authorization: `Bearer ${t}` });

    const socket = await connectSocket(laptop);
    const dropped = new Promise((resolve) => socket.once('disconnect', resolve));

    assert.equal((await api.post('/api/auth/logout').set(bearer(laptop))).status, 204);

    assert.equal(await dropped, 'io server disconnect', 'live socket of that session is closed');
    assert.equal((await api.get('/api/auth/me').set(bearer(laptop))).status, 401);
    assert.equal((await api.get('/api/equipment').set(bearer(laptop))).status, 401);
    await assert.rejects(connectSocket(laptop), /Invalid or expired session/);

    // Other sessions of the same user are unaffected.
    assert.equal((await api.get('/api/auth/me').set(bearer(phone))).status, 200);

    // Logging out twice is harmless only while authenticated: the token is now invalid.
    assert.equal((await api.post('/api/auth/logout').set(bearer(laptop))).status, 401);
  });

  test('revoked tokens are cleaned up automatically when they expire (TTL index)', async () => {
    const indexes = await mongoose.connection.db.collection('revokedtokens').indexes();
    const ttl = indexes.find((i) => i.key.expiresAt === 1);
    assert.equal(ttl?.expireAfterSeconds, 0);
  });

  test('tokens without a jti (not issued by this server) are rejected', async () => {
    const jwt = require('jsonwebtoken');
    const config = require('../src/config/env');
    const forged = jwt.sign({ sub: user._id, name: 'x' }, config.jwt.secret);
    assert.equal((await api.get('/api/auth/me').set('Authorization', `Bearer ${forged}`)).status, 401);
  });
});

describe('equipment CRUD', () => {
  let id;

  test('create validates input', async () => {
    const res = await api.post('/api/equipment').set(auth()).send({ name: ' ', status: 'Broken' });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errors.map((e) => e.field).sort(), ['name', 'status', 'type']);
  });

  test('create, read, update, patch status, delete', async () => {
    const created = await api
      .post('/api/equipment')
      .set(auth())
      .send({ name: '  Dell Latitude 7440 ', type: 'Laptop', status: 'Available' });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.name, 'Dell Latitude 7440');
    id = created.body.data._id;

    const list = await api.get('/api/equipment').set(auth());
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);

    const updated = await api
      .put(`/api/equipment/${id}`)
      .set(auth())
      .send({ name: 'Dell Latitude 7450', type: 'Laptop', status: 'In Use' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.name, 'Dell Latitude 7450');

    const patched = await api
      .patch(`/api/equipment/${id}/status`)
      .set(auth())
      .send({ status: 'Maintenance' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.status, 'Maintenance');

    const del = await api.delete(`/api/equipment/${id}`).set(auth());
    assert.equal(del.status, 204);
    assert.equal((await api.get(`/api/equipment/${id}`).set(auth())).status, 404);
  });

  test('invalid ids and unknown routes return clean errors', async () => {
    assert.equal((await api.get('/api/equipment/not-an-id').set(auth())).status, 400);
    const missing = await api.get('/api/nope');
    assert.equal(missing.status, 404);
    assert.equal(missing.body.success, false);
  });

  test('filters escape regex input and reject array params', async () => {
    await api.post('/api/equipment').set(auth()).send({ name: 'Drill', type: 'Tool (A)', status: 'Available' });
    const res = await api.get('/api/equipment').set(auth()).query({ type: 'tool (a)' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);

    const regexy = await api.get('/api/equipment').set(auth()).query({ search: '.*' });
    assert.equal(regexy.body.data.length, 0, '".*" must be treated literally');

    const arr = await api.get('/api/equipment?type=a&type=b').set(auth());
    assert.equal(arr.status, 400);
  });

  test('malformed JSON returns 400', async () => {
    const res = await api
      .post('/api/equipment')
      .set(auth())
      .set('Content-Type', 'application/json')
      .send('{"name":');
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Malformed JSON body');
  });
});

describe('real-time sync', () => {
  test('socket handshake rejects missing or invalid tokens', async () => {
    await assert.rejects(connectSocket(null), /Authentication required/);
    await assert.rejects(connectSocket('garbage'), /Invalid or expired session/);
  });

  test('changes are broadcast to every connected client with the actor', async () => {
    const tabA = await connectSocket(token);
    const tabB = await connectSocket(token);
    try {
      const createdA = nextEvent(tabA, 'equipmentCreated');
      const createdB = nextEvent(tabB, 'equipmentCreated');
      const res = await api
        .post('/api/equipment')
        .set(auth())
        .set('X-Client-Id', 'tab-a')
        .send({ name: 'Canon EOS R6', type: 'Camera', status: 'Available' });
      const [evA, evB] = await Promise.all([createdA, createdB]);
      assert.equal(evA.record._id, res.body.data._id);
      assert.equal(evB.record._id, res.body.data._id);
      assert.equal(evB.clientId, 'tab-a');
      assert.deepEqual(evB.by, { id: user._id, name: 'Jane Doe' });

      const updated = nextEvent(tabB, 'equipmentUpdated');
      await api
        .patch(`/api/equipment/${res.body.data._id}/status`)
        .set(auth())
        .send({ status: 'In Use' });
      assert.equal((await updated).record.status, 'In Use');

      const deleted = nextEvent(tabB, 'equipmentDeleted');
      await api.delete(`/api/equipment/${res.body.data._id}`).set(auth());
      const ev = await deleted;
      assert.equal(ev.id, res.body.data._id);
      assert.equal(ev.name, 'Canon EOS R6');
    } finally {
      tabA.close();
      tabB.close();
    }
  });
});
