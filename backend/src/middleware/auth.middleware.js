const { authenticate } = require('../services/auth.service');
const HttpError = require('../utils/http-error');

async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw HttpError.unauthorized();
  req.user = await authenticate(token);
  next();
}

module.exports = { requireAuth };
