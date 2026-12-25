const asyncHandler = require('../utils/async-handler');
const service = require('../services/auth.service');
const { disconnectSession } = require('../sockets/emitter');

exports.register = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await service.register(req.body) });
});

exports.login = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.login(req.body) });
});

exports.logout = asyncHandler(async (req, res) => {
  await service.logout(req.user);
  disconnectSession(req.user.jti);
  res.status(204).send();
});

exports.me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getUser(req.user.id) });
});
