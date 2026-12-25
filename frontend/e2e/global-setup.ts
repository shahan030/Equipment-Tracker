/** Wipes the throwaway e2e database so every run starts empty. */
export default async function globalSetup(): Promise<void> {
  // Reuse the backend's driver rather than adding MongoDB as a frontend dependency.
  const { default: mongoose } = await import('../../backend/node_modules/mongoose/index.js');
  const uri = process.env['E2E_MONGO_URI'] ?? 'mongodb://localhost:27017/equipment_tracker_e2e';
  if (!/_e2e(\?|$)/.test(uri)) throw new Error(`Refusing to wipe a non-e2e database: ${uri}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
