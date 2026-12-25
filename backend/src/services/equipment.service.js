const { isValidObjectId } = require('mongoose');
const { Equipment, EQUIPMENT_STATUSES } = require('../models/equipment.model');
const HttpError = require('../utils/http-error');
const { emitEquipmentCreated, emitEquipmentUpdated, emitEquipmentDeleted } = require('../sockets/emitter');

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Query values must be single strings (rejects ?type=a&type=b).
function readFilter(value, name) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 100) {
    throw HttpError.badRequest(`Invalid ${name} filter`);
  }
  return value.trim() || undefined;
}

async function findOrThrow(id) {
  if (!isValidObjectId(id)) throw HttpError.badRequest('Invalid equipment id');
  const equipment = await Equipment.findById(id);
  if (!equipment) throw HttpError.notFound('Equipment not found');
  return equipment;
}

async function listEquipment(query = {}) {
  const status = readFilter(query.status, 'status');
  const type = readFilter(query.type, 'type');
  const search = readFilter(query.search, 'search');
  const filter = {};

  if (status) {
    if (!EQUIPMENT_STATUSES.includes(status)) throw HttpError.badRequest('Invalid status filter');
    filter.status = status;
  }
  if (type) filter.type = new RegExp(`^${escapeRegExp(type)}$`, 'i');
  if (search) {
    const pattern = new RegExp(escapeRegExp(search), 'i');
    filter.$or = [{ name: pattern }, { type: pattern }];
  }

  return Equipment.find(filter).sort({ createdAt: -1 });
}

function getEquipmentById(id) {
  return findOrThrow(id);
}

async function createEquipment({ name, type, status }, actor) {
  const equipment = await Equipment.create({ name, type, status });
  emitEquipmentCreated(equipment.toJSON(), actor);
  return equipment;
}

async function updateEquipment(id, { name, type, status }, actor) {
  const equipment = await findOrThrow(id);
  equipment.set({ name, type, status });
  await equipment.save();
  emitEquipmentUpdated(equipment.toJSON(), actor);
  return equipment;
}

async function updateEquipmentStatus(id, status, actor) {
  const equipment = await findOrThrow(id);
  equipment.status = status;
  await equipment.save();
  emitEquipmentUpdated(equipment.toJSON(), actor);
  return equipment;
}

async function deleteEquipment(id, actor) {
  const equipment = await findOrThrow(id);
  await equipment.deleteOne();
  emitEquipmentDeleted(equipment, actor);
}

module.exports = {
  listEquipment,
  getEquipmentById,
  createEquipment,
  updateEquipment,
  updateEquipmentStatus,
  deleteEquipment,
};
