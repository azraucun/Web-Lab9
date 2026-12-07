// seed-admin.js — creates (or replaces) ONE administrator from ADMIN_EMAIL and ADMIN_PASSWORD.
// This is the only way to create an admin: the API never does it.
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import User from './models/User.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/readinglist';
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

if (!ADMIN_EMAIL) {
  console.error('ADMIN_EMAIL is missing in server/.env');
  process.exit(1);
}
if (!ADMIN_PASSWORD) {
  console.error('ADMIN_PASSWORD is missing in server/.env');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 8 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
  console.error('ADMIN_PASSWORD must be 8 characters to 72 bytes long');
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await User.init();
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await User.deleteOne({ email: ADMIN_EMAIL.trim().toLowerCase() }); // "or replaces"
  const admin = await User.create({ email: ADMIN_EMAIL, passwordHash, role: 'admin' });
  console.log(`Administrator ${admin.email} is ready`);
} catch (err) {
  console.error('Creating the administrator failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}