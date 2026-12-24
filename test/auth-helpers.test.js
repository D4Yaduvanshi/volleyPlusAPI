const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashOtp,
  isValidPassword,
  matchesOtp,
  normalizeEmail,
  normalizePhone,
  normalizeUsername
} = require('../src/auth-helpers');

test('normalizes email and username identifiers', () => {
  assert.equal(normalizeEmail('  User@Example.com '), 'user@example.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeUsername('  Volley_User-1 '), 'volley_user-1');
  assert.equal(normalizeUsername('ab'), null);
});

test('accepts only E.164 formatted phone numbers', () => {
  assert.equal(normalizePhone('+14155552671'), '+14155552671');
  assert.equal(normalizePhone('4155552671'), null);
});

test('enforces password length without allowing bcrypt truncation', () => {
  assert.equal(isValidPassword('correct-horse-battery'), true);
  assert.equal(isValidPassword('short'), false);
  assert.equal(isValidPassword('x'.repeat(73)), false);
});

test('OTP verification compares fixed-size HMACs and binds the phone number', () => {
  const secret = 'a'.repeat(32);
  const saved = hashOtp('+14155552671', '123456', secret);
  assert.equal(matchesOtp('+14155552671', '123456', saved, secret), true);
  assert.equal(matchesOtp('+14155552671', '654321', saved, secret), false);
  assert.equal(matchesOtp('+14155552672', '123456', saved, secret), false);
  assert.equal(matchesOtp('+14155552671', '123456', Buffer.from('bad'), secret), false);
});
