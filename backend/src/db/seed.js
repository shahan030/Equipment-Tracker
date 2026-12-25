// Adds a demo account and sample equipment to a development database.
//   npm run seed              add data if missing
//   npm run seed -- --reset   wipe users and equipment first
require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const config = require('../config/env');
const { Equipment } = require('../models/equipment.model');
const { User } = require('../models/user.model');
const { applySchemaValidation } = require('./validators');

const DEMO_USER = {
  name: 'Demo User',
  email: process.env.SEED_EMAIL || 'demo@example.com',
  password: process.env.SEED_PASSWORD || 'demo12345',
};

const SAMPLE_EQUIPMENT = [
  { name: 'Dell Latitude 7440', type: 'Laptop', status: 'Available' },
  { name: 'Epson EB-W51 Projector', type: 'Projector', status: 'In Use' },
  { name: 'Bosch GSB 18V Drill', type: 'Power Tool', status: 'Maintenance' },
  { name: 'Canon EOS R6', type: 'Camera', status: 'In Use' },
  { name: 'Cisco Catalyst 9200', type: 'Network Switch', status: 'Available' },
  { name: 'Toyota 8FGU25 Forklift', type: 'Vehicle', status: 'Maintenance' },
  { name: 'MacBook Pro 14"', type: 'Laptop', status: 'Available' },
  { name: 'Fluke 87V Multimeter', type: 'Test Equipment', status: 'In Use' },
];

async function seed({ reset = false } = {}) {
  if (config.isProduction) throw new Error('Refusing to seed a production database');

  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  try {
    if (reset) {
      await Promise.all([Equipment.deleteMany({}), User.deleteMany({})]);
      console.log('[seed] Cleared equipment and users');
    }
    await applySchemaValidation();

    if (await User.exists({ email: DEMO_USER.email })) {
      console.log(`[seed] Demo account already exists: ${DEMO_USER.email}`);
    } else {
      const passwordHash = await User.hashPassword(DEMO_USER.password);
      await User.create({ name: DEMO_USER.name, email: DEMO_USER.email, passwordHash });
      console.log(`[seed] Demo account: ${DEMO_USER.email} / ${DEMO_USER.password}`);
    }

    if ((await Equipment.estimatedDocumentCount()) === 0) {
      await Equipment.insertMany(SAMPLE_EQUIPMENT);
      console.log(`[seed] Inserted ${SAMPLE_EQUIPMENT.length} equipment items`);
    } else {
      console.log('[seed] Equipment already present; skipped (use --reset to replace)');
    }
  } finally {
    await mongoose.disconnect();
  }
}

seed({ reset: process.argv.includes('--reset') }).catch((err) => {
  console.error('[seed] Failed:', err.message);
  process.exit(1);
});
