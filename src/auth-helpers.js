const crypto = require('node:crypto');

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function normalizeUsername(value) {
  if (typeof value !== 'string') return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9._-]{3,30}$/.test(username) ? username : null;
}

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const phone = value.trim();
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

function isValidPassword(value) {
  return typeof value === 'string'
    && value.length >= 12
    && Buffer.byteLength(value, 'utf8') <= 72;
}

function hashOtp(phone, code, secret) {
  return crypto.createHmac('sha256', secret).update(`${phone}:${code}`).digest();
}

function matchesOtp(phone, code, storedHash, secret) {
  if (!Buffer.isBuffer(storedHash) || storedHash.length !== 32) return false;
  const candidate = hashOtp(phone, code, secret);
  return crypto.timingSafeEqual(candidate, storedHash);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {
  hashOtp,
  hashToken,
  isValidPassword,
  matchesOtp,
  normalizeEmail,
  normalizePhone,
  normalizeUsername
};
