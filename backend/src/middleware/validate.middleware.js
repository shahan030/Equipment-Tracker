const { isValidObjectId } = require('mongoose');
const { EQUIPMENT_STATUSES, EQUIPMENT_RULES } = require('../models/equipment.model');
const HttpError = require('../utils/http-error');

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function checkText(errors, field, label, value, maxLength) {
  if (!isText(value)) errors.push({ field, message: `${label} is required` });
  else if (value.trim().length > maxLength) {
    errors.push({ field, message: `${label} must be at most ${maxLength} characters` });
  }
}

function checkStatus(errors, status) {
  if (status === undefined) errors.push({ field: 'status', message: 'Status is required' });
  else if (!EQUIPMENT_STATUSES.includes(status)) {
    errors.push({ field: 'status', message: `Status must be one of: ${EQUIPMENT_STATUSES.join(', ')}` });
  }
}

function throwIfAny(errors) {
  if (errors.length) throw HttpError.badRequest('Validation failed', errors);
}

function validateEquipmentBody(req, _res, next) {
  const { name, type, status } = req.body ?? {};
  const errors = [];
  checkText(errors, 'name', 'Name', name, EQUIPMENT_RULES.nameMaxLength);
  checkText(errors, 'type', 'Type', type, EQUIPMENT_RULES.typeMaxLength);
  checkStatus(errors, status);
  throwIfAny(errors);

  req.body = { name: name.trim(), type: type.trim(), status };
  next();
}

function validateStatusBody(req, _res, next) {
  const errors = [];
  checkStatus(errors, req.body?.status);
  throwIfAny(errors);
  next();
}

function validateIdParam(req, _res, next) {
  if (!isValidObjectId(req.params.id)) throw HttpError.badRequest('Invalid equipment id');
  next();
}

function requireJsonBody(req, _res, next) {
  if (!req.is('json')) throw HttpError.badRequest('Content-Type must be application/json');
  next();
}

module.exports = {
  isText,
  checkText,
  throwIfAny,
  validateEquipmentBody,
  validateStatusBody,
  validateIdParam,
  requireJsonBody,
};
