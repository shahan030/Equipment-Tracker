const { USER_RULES, EMAIL_PATTERN } = require('../models/user.model');
const { isText, checkText, throwIfAny } = require('./validate.middleware');

function checkEmail(errors, email) {
  if (!isText(email)) errors.push({ field: 'email', message: 'Email is required' });
  else if (email.length > USER_RULES.emailMaxLength || !EMAIL_PATTERN.test(email.trim())) {
    errors.push({ field: 'email', message: 'Enter a valid email address' });
  }
}

function validateRegisterBody(req, _res, next) {
  const { name, email, password } = req.body ?? {};
  const { nameMaxLength, passwordMinLength, passwordMaxLength } = USER_RULES;
  const errors = [];

  checkText(errors, 'name', 'Name', name, nameMaxLength);
  checkEmail(errors, email);
  if (typeof password !== 'string' || !password) {
    errors.push({ field: 'password', message: 'Password is required' });
  } else if (password.length < passwordMinLength) {
    errors.push({ field: 'password', message: `Password must be at least ${passwordMinLength} characters` });
  } else if (Buffer.byteLength(password) > passwordMaxLength) {
    // bcrypt ignores everything after 72 bytes.
    errors.push({ field: 'password', message: `Password must be at most ${passwordMaxLength} bytes` });
  }
  throwIfAny(errors);

  req.body = { name: name.trim(), email: email.trim().toLowerCase(), password };
  next();
}

function validateLoginBody(req, _res, next) {
  const { email, password } = req.body ?? {};
  const errors = [];

  checkEmail(errors, email);
  if (typeof password !== 'string' || !password) {
    errors.push({ field: 'password', message: 'Password is required' });
  }
  throwIfAny(errors);

  req.body = { email: email.trim().toLowerCase(), password };
  next();
}

module.exports = { validateRegisterBody, validateLoginBody };
