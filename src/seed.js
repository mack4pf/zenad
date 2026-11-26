// Admin login from .env: ADMIN_SEED_EMAIL + ADMIN_SEED_PASSWORD.
// Runs when the server starts AND when that email logs in, re-reading .env each time,
// so a changed .env works without restarting the server.
const path = require('path');
const bcrypt = require('bcryptjs');
const { User } = require('./models');

function readSeed() {
  try { require('dotenv').config({ path: path.join(__dirname, '..', '.env'), override: process.env.NODE_ENV !== 'test', quiet: true }); } catch { /* .env optional */ }
  return { email: String(process.env.ADMIN_SEED_EMAIL || '').trim().toLowerCase(), password: String(process.env.ADMIN_SEED_PASSWORD || '') };
}

async function ensureAdmin() {
  const { email, password } = readSeed();
  if (!email || password.length < 8) return null;
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({ email, name: 'Admin', passwordHash: await bcrypt.hash(password, 12) });
    console.log(`Admin account created: ${email}`);
  } else if (!(await bcrypt.compare(password, user.passwordHash))) {
    user.passwordHash = await bcrypt.hash(password, 12);
    await user.save();
    console.log(`Admin password updated from .env for ${email}`);
  }
  return user;
}

const isSeedEmail = (email) => { const s = readSeed().email; return !!s && String(email || '').trim().toLowerCase() === s; };

module.exports = { ensureAdmin, isSeedEmail };
