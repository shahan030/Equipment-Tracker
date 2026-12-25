const express = require('express');
const controller = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { authLimiter } = require('../middleware/security.middleware');
const { requireJsonBody } = require('../middleware/validate.middleware');
const { validateRegisterBody, validateLoginBody } = require('../middleware/validate-auth.middleware');

const router = express.Router();

router.post('/register', authLimiter, requireJsonBody, validateRegisterBody, controller.register);
router.post('/login', authLimiter, requireJsonBody, validateLoginBody, controller.login);
router.get('/me', requireAuth, controller.me);
router.post('/logout', requireAuth, controller.logout);

module.exports = router;
