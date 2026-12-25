/**
 * Database layer tests (DB-01 … DB-10): connection, schemas, validation (Mongoose + MongoDB
 * $jsonSchema), timestamps, indexes and CRUD. Uses its own throwaway database.
 */
process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.MONGO_DB_TEST || 'mongodb://localhost:27017/equipment_tracker_db_test';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const connectDB = require('../src/config/db');
const { applySchemaValidation } = require('../src/db/validators');
const { Equipment, EQUIPMENT_STATUSES } = require('../src/models/equipment.model');
const { User } = require('../src/models/user.model');

const DOC_VALIDATION_FAILED = 121;
const DUPLICATE_KEY = 11000;

let db;

before(async () => {
  await connectDB();
  db = mongoose.connection.db;
  await db.dropDatabase();
  await applySchemaValidation();
});

after(async () => {
  await db.dropDatabase();
  await mongoose.disconnect();
});

/** Asserts a Mongoose ValidationError on exactly these paths. */
async function assertInvalid(promise, paths) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'ValidationError');
    assert.deepEqual(Object.keys(err.errors).sort(), [...paths].sort());
    return true;
  });
}

describe('DB-01/02 connection', () => {
  test('connects through Mongoose and the server answers ping', async () => {
    assert.equal(mongoose.connection.readyState, 1);
    assert.equal((await db.admin().ping()).ok, 1);
  });

  test('collections exist with a strict $jsonSchema validator', async () => {
    for (const name of ['equipment', 'users']) {
      const [info] = await db.listCollections({ name }).toArray();
      assert.ok(info, `${name} collection exists`);
      assert.ok(info.options.validator.$jsonSchema, `${name} has a $jsonSchema validator`);
      assert.equal(info.options.validationLevel, 'strict');
      assert.equal(info.options.validationAction, 'error');
    }
  });

  test('applying validators is idempotent (safe on every start)', async () => {
    await applySchemaValidation();
    await applySchemaValidation();
  });
});

describe('DB-03…07 equipment schema', () => {
  test('stores name, type, status with trimmed values and default status', async () => {
    const doc = await Equipment.create({ name: '  Dell XPS  ', type: ' Laptop ' });
    assert.equal(doc.name, 'Dell XPS');
    assert.equal(doc.type, 'Laptop');
    assert.equal(doc.status, 'Available');
  });

  test('status enum is exactly Available / In Use / Maintenance', async () => {
    assert.deepEqual(EQUIPMENT_STATUSES, ['Available', 'In Use', 'Maintenance']);
    for (const status of EQUIPMENT_STATUSES) {
      await Equipment.create({ name: `Item ${status}`, type: 'Test', status });
    }
    await assertInvalid(Equipment.create({ name: 'X', type: 'Y', status: 'Broken' }), ['status']);
    await assertInvalid(Equipment.create({ name: 'X', type: 'Y', status: 'available' }), ['status']);
  });

  test('timestamps: createdAt/updatedAt set on create; updatedAt moves on update', async () => {
    const doc = await Equipment.create({ name: 'Projector', type: 'AV' });
    assert.ok(doc.createdAt instanceof Date);
    assert.ok(doc.updatedAt instanceof Date);
    const { createdAt, updatedAt } = doc;

    await new Promise((r) => setTimeout(r, 15));
    doc.status = 'In Use';
    await doc.save();
    assert.equal(doc.createdAt.getTime(), createdAt.getTime(), 'createdAt never changes');
    assert.ok(doc.updatedAt > updatedAt, 'updatedAt advances');
  });

  test('Mongoose validation: required, blank and max length', async () => {
    await assertInvalid(Equipment.create({}), ['name', 'type']);
    await assertInvalid(Equipment.create({ name: '   ', type: '\t' }), ['name', 'type']);
    await assertInvalid(
      Equipment.create({ name: 'n'.repeat(101), type: 't'.repeat(51) }),
      ['name', 'type'],
    );
    await Equipment.create({ name: 'n'.repeat(100), type: 't'.repeat(50) }); // boundaries OK
  });

  test('validators also run on findOneAndUpdate (runValidators)', async () => {
    const doc = await Equipment.create({ name: 'Drill', type: 'Tool' });
    await assert.rejects(
      Equipment.findByIdAndUpdate(doc._id, { status: 'Lost' }, { runValidators: true }),
      { name: 'ValidationError' },
    );
  });

  test('unknown fields are dropped by the schema', async () => {
    const doc = await Equipment.create({ name: 'Camera', type: 'AV', owner: 'bob', isAdmin: true });
    const raw = await db.collection('equipment').findOne({ _id: doc._id });
    assert.equal(raw.owner, undefined);
    assert.equal(raw.isAdmin, undefined);
  });

  test('DB-level validator rejects bad documents written without Mongoose', async () => {
    const raw = db.collection('equipment');
    const now = new Date();
    const valid = { name: 'Raw', type: 'Direct', status: 'Available', createdAt: now, updatedAt: now };

    await raw.insertOne({ ...valid }); // a well-formed raw insert is allowed

    const bad = [
      { ...valid, status: 'Broken' },
      { ...valid, name: '' },
      { ...valid, name: '   ' },
      { ...valid, type: 't'.repeat(51) },
      { ...valid, extra: 'not in schema' },
      { name: 'No timestamps', type: 'X', status: 'Available' },
      { ...valid, createdAt: 'yesterday' },
    ];
    for (const doc of bad) {
      await assert.rejects(raw.insertOne(doc), { code: DOC_VALIDATION_FAILED }, JSON.stringify(doc));
    }
    await assert.rejects(
      raw.updateOne({ name: 'Raw' }, { $set: { status: 'Gone' } }),
      { code: DOC_VALIDATION_FAILED },
    );
  });
});

describe('DB-08 user schema', () => {
  const hash = () => User.hashPassword('password123');

  test('stores normalised email and hides the password hash by default', async () => {
    const user = await User.create({ name: 'Ann', email: '  Ann@Example.COM ', passwordHash: await hash() });
    assert.equal(user.email, 'ann@example.com');

    const fetched = await User.findById(user._id);
    assert.equal(fetched.passwordHash, undefined, 'passwordHash is select:false');
    const withHash = await User.findById(user._id).select('+passwordHash');
    assert.ok(await withHash.verifyPassword('password123'));
    assert.equal(await withHash.verifyPassword('wrong-password'), false);
    assert.equal(JSON.stringify(withHash).includes('passwordHash'), false, 'never serialised');
  });

  test('email is unique (case-insensitive via normalisation)', async () => {
    await assert.rejects(
      User.create({ name: 'Ann 2', email: 'ANN@example.com', passwordHash: await hash() }),
      { code: DUPLICATE_KEY },
    );
  });

  test('Mongoose validation: required fields and email format', async () => {
    await assertInvalid(User.create({}), ['name', 'email', 'passwordHash']);
    await assertInvalid(
      User.create({ name: 'Bad', email: 'not-an-email', passwordHash: await hash() }),
      ['email'],
    );
  });

  test('DB-level validator refuses plaintext passwords and bad emails', async () => {
    const raw = db.collection('users');
    const now = new Date();
    const base = { name: 'Raw', email: 'raw@example.com', createdAt: now, updatedAt: now };
    await assert.rejects(raw.insertOne({ ...base, passwordHash: 'hunter2' }), {
      code: DOC_VALIDATION_FAILED,
    });
    await assert.rejects(raw.insertOne({ ...base, email: 'nope', passwordHash: await hash() }), {
      code: DOC_VALIDATION_FAILED,
    });
  });

  test('query filters are sanitised against operator injection', async () => {
    // e.g. a login body of { "email": { "$ne": null } } must not match every user.
    await assert.rejects(User.findOne({ email: { $ne: null } }), { name: 'CastError' });
  });
});

describe('DB-09 indexes', () => {
  const keysOf = async (collection) =>
    (await db.collection(collection).indexes()).map((i) => ({ key: i.key, unique: !!i.unique }));

  test('expected indexes exist', async () => {
    const equipment = await keysOf('equipment');
    assert.ok(equipment.some((i) => JSON.stringify(i.key) === '{"createdAt":-1}'));
    assert.ok(equipment.some((i) => JSON.stringify(i.key) === '{"status":1,"createdAt":-1}'));

    const users = await keysOf('users');
    assert.ok(users.some((i) => JSON.stringify(i.key) === '{"email":1}' && i.unique));
  });

  /** Winning plan stages, flattened. */
  const stagesOf = (plan) => {
    const stages = [];
    for (let node = plan; node; node = node.inputStage) stages.push(node.stage);
    return stages;
  };

  test('dashboard queries use indexes instead of scanning the collection', async () => {
    const byStatus = await Equipment.find({ status: 'In Use' }).sort({ createdAt: -1 }).explain();
    const statusStages = stagesOf(byStatus.queryPlanner.winningPlan);
    assert.ok(statusStages.includes('IXSCAN'), `status filter stages: ${statusStages}`);
    assert.ok(!statusStages.includes('SORT'), 'sort is served by the index (no in-memory sort)');

    const all = await Equipment.find({}).sort({ createdAt: -1 }).explain();
    assert.ok(stagesOf(all.queryPlanner.winningPlan).includes('IXSCAN'));

    // MongoDB 8 uses EXPRESS_IXSCAN (a fast path) for equality on a unique index.
    const login = await User.findOne({ email: 'ann@example.com' }).explain();
    const loginStages = stagesOf(login.queryPlanner.winningPlan);
    assert.ok(loginStages.some((s) => /IXSCAN$/.test(s)), `login lookup stages: ${loginStages}`);
  });
});

describe('DB-10 CRUD operations', () => {
  test('create → read → update → delete', async () => {
    const created = await Equipment.create({ name: 'Fluke 87V', type: 'Test Equipment', status: 'Available' });

    const read = await Equipment.findById(created._id);
    assert.equal(read.name, 'Fluke 87V');

    read.status = 'Maintenance';
    read.name = 'Fluke 87V Multimeter';
    await read.save();
    const updated = await Equipment.findById(created._id);
    assert.equal(updated.status, 'Maintenance');
    assert.equal(updated.name, 'Fluke 87V Multimeter');

    await updated.deleteOne();
    assert.equal(await Equipment.findById(created._id), null);
  });

  test('list filtered by status, newest first', async () => {
    await Equipment.deleteMany({});
    await Equipment.create({ name: 'Old', type: 'T', status: 'In Use' });
    await new Promise((r) => setTimeout(r, 5));
    await Equipment.create({ name: 'Other', type: 'T', status: 'Available' });
    await new Promise((r) => setTimeout(r, 5));
    await Equipment.create({ name: 'New', type: 'T', status: 'In Use' });

    const inUse = await Equipment.find({ status: 'In Use' }).sort({ createdAt: -1 });
    assert.deepEqual(inUse.map((e) => e.name), ['New', 'Old']);
  });

  test('JSON shape sent to clients: string ids and ISO dates, no internals', async () => {
    const doc = await Equipment.create({ name: 'Switch', type: 'Network' });
    const json = doc.toJSON();
    assert.equal(typeof json._id, 'string');
    assert.match(json.createdAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(json.__v, undefined);
  });
});
