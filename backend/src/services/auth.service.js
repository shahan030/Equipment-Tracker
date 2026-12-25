const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User } = require('../models/user.model');
const { RevokedToken } = require('../models/revoked-token.model');
const HttpError = require('../utils/http-error');
const config = require('../config/env');

const invalidSession = () => HttpError.unauthorized('Invalid or expired session. Please sign in again.');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), name: user.name }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.expiresIn,
    jwtid: crypto.randomUUID(),
  });
}

// Returns { id, name, jti, exp } for a valid, not-signed-out token; throws 401 otherwise.
async function authenticate(token) {
  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
  } catch {
    throw invalidSession();
  }
  if (typeof payload.sub !== 'string' || typeof payload.jti !== 'string') throw invalidSession();
  if (await RevokedToken.exists({ jti: payload.jti })) throw invalidSession();
  return { id: payload.sub, name: payload.name, jti: payload.jti, exp: payload.exp };
}

async function register({ name, email, password }) {
  if (await User.exists({ email })) {
    throw HttpError.conflict('An account with this email already exists');
  }
  const user = await User.create({ name, email, passwordHash: await User.hashPassword(password) });
  return { token: signToken(user), user };
}

// Used for unknown emails so a failed login takes the same time either way
// (otherwise response time would reveal which emails are registered).
const dummyHash = User.hashPassword('dummy-password');

async function login({ email, password }) {
  const wrongCredentials = HttpError.unauthorized('Incorrect email or password');
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(password, await dummyHash);
    throw wrongCredentials;
  }
  if (!(await user.verifyPassword(password))) throw wrongCredentials;

  return { token: signToken(user), user };
}

async function logout({ jti, exp }) {
  await RevokedToken.updateOne(
    { jti },
    { $setOnInsert: { jti, expiresAt: new Date(exp * 1000) } },
    { upsert: true },
  );
}

async function getUser(id) {
  const user = await User.findById(id);
  if (!user) throw HttpError.unauthorized('Account no longer exists');
  return user;
}

module.exports = { register, login, logout, getUser, authenticate };
