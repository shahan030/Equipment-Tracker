const { rateLimit } = require('express-rate-limit');
const config = require('../config/env');

const limiter = (windowMs, limit, message, extra = {}) =>
  rateLimit({
    windowMs,
    limit: config.isTest ? 10_000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message },
    ...extra,
  });

const apiLimiter = limiter(60_000, 300, 'Too many requests. Please slow down.');

// Only failed sign-in attempts count.
const authLimiter = limiter(15 * 60_000, 20, 'Too many sign-in attempts. Please try again later.', {
  skipSuccessfulRequests: true,
});

module.exports = { apiLimiter, authLimiter };
