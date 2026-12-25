const mongoose = require('mongoose');
const { Equipment, EQUIPMENT_STATUSES, EQUIPMENT_RULES } = require('../models/equipment.model');
const { User, USER_RULES, EMAIL_PATTERN } = require('../models/user.model');

// MongoDB-level validation: rejects bad documents even when they are written
// without Mongoose (mongosh, scripts, other services).

const text = (maxLength) => ({ bsonType: 'string', minLength: 1, maxLength, pattern: '\\S' });
const date = { bsonType: 'date' };

const RULES = [
  {
    model: Equipment,
    schema: {
      bsonType: 'object',
      required: ['name', 'type', 'status', 'createdAt', 'updatedAt'],
      additionalProperties: false,
      properties: {
        _id: { bsonType: 'objectId' },
        name: text(EQUIPMENT_RULES.nameMaxLength),
        type: text(EQUIPMENT_RULES.typeMaxLength),
        status: { enum: EQUIPMENT_STATUSES },
        createdAt: date,
        updatedAt: date,
      },
    },
  },
  {
    model: User,
    schema: {
      bsonType: 'object',
      required: ['name', 'email', 'passwordHash', 'createdAt', 'updatedAt'],
      additionalProperties: false,
      properties: {
        _id: { bsonType: 'objectId' },
        name: text(USER_RULES.nameMaxLength),
        email: { bsonType: 'string', maxLength: USER_RULES.emailMaxLength, pattern: EMAIL_PATTERN.source },
        passwordHash: { bsonType: 'string', pattern: '^\\$2[aby]\\$\\d{2}\\$.{53}$' }, // bcrypt only
        createdAt: date,
        updatedAt: date,
      },
    },
  },
];

const COLLECTION_EXISTS = 48;

// Safe to run on every start.
async function applySchemaValidation(db = mongoose.connection.db) {
  for (const { model, schema } of RULES) {
    // Let Mongoose finish its automatic index build first: collMod fails while an
    // index build is still running on the collection (seen on a fresh database).
    await model.init();
    const name = model.collection.collectionName;
    const options = { validator: { $jsonSchema: schema }, validationLevel: 'strict', validationAction: 'error' };
    try {
      await db.createCollection(name, options);
    } catch (err) {
      if (err.code !== COLLECTION_EXISTS) throw err;
      await db.command({ collMod: name, ...options });
    }
    await model.createIndexes();
  }
}

module.exports = { applySchemaValidation };
