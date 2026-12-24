const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app');

test('serves Swagger UI and OpenAPI and returns database readiness', async (t) => {
  let registeredUser;
  let registeredIdentifier;
  let storedPasswordHash;
  const pool = {
    query: async (sql, params = []) => {
      if (sql === 'SELECT 1') return { rowCount: 1, rows: [{ '?column?': 1 }] };
      if (sql.includes('INSERT INTO auth_sessions')) return { rowCount: 1, rows: [] };
      if (sql.includes('UPDATE auth_sessions')) return { rowCount: 1, rows: [{ id: 'session' }] };
      if (sql.includes('FROM auth_identities i JOIN users u')) {
        return registeredUser && params[0] === registeredIdentifier
          ? { rowCount: 1, rows: [{ ...registeredUser, password_hash: storedPasswordHash }] }
          : { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    },
    connect: async () => ({
      query: async (sql, params = []) => {
        if (sql.includes('INSERT INTO users')) {
          registeredUser = {
            id: '00000000-0000-4000-8000-000000000001',
            email: params[0],
            username: params[1],
            phone: null,
            display_name: params[2]
          };
          return {
            rowCount: 1,
            rows: [registeredUser]
          };
        }
        if (sql.includes('INSERT INTO auth_identities')) {
          registeredIdentifier = params[1];
          storedPasswordHash = params[2];
        }
        return { rowCount: 1, rows: [] };
      },
      release: () => {}
    })
  };
  const secret = 'a'.repeat(32);
  const app = createApp({
    pool,
    authConfig: {
      accessSecret: secret,
      refreshSecret: 'b'.repeat(32),
      otpSecret: 'c'.repeat(32),
      googleClientIds: [],
      metaPhoneNumberId: null,
      metaAccessToken: null,
      metaGraphApiVersion: 'v22.0',
      metaOtpTemplateName: null,
      metaOtpTemplateLanguage: 'en_US'
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const docs = await fetch(`${baseUrl}/docs/`);
  assert.equal(docs.status, 200);
  assert.match(await docs.text(), /Swagger UI/);
  assert.match(docs.headers.get('content-security-policy'), /unsafe-inline/);

  const specification = await fetch(`${baseUrl}/openapi.json`);
  assert.equal(specification.status, 200);
  const document = await specification.json();
  assert.ok(document.paths['/auth/google']);
  assert.ok(document.paths['/auth/whatsapp/verify-otp']);

  const health = await fetch(`${baseUrl}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', database: 'ok' });

  const registration = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'volley_test', password: 'a-long-enough-password' })
  });
  assert.equal(registration.status, 201);
  const account = await registration.json();
  assert.equal(account.user.username, 'volley_test');
  assert.ok(account.accessToken);
  assert.ok(account.refreshToken);

  const usernameLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'VOLLEY_TEST', password: 'a-long-enough-password' })
  });
  assert.equal(usernameLogin.status, 200);

  const refreshed = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: account.refreshToken })
  });
  assert.equal(refreshed.status, 200);
  const refreshedTokens = await refreshed.json();
  assert.notEqual(refreshedTokens.refreshToken, account.refreshToken);

  const logout = await fetch(`${baseUrl}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${refreshedTokens.accessToken}` }
  });
  assert.equal(logout.status, 204);

  const missingLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'missing@example.com', password: 'valid-length-password' })
  });
  assert.equal(missingLogin.status, 401);
  assert.deepEqual(await missingLogin.json(), { error: 'Invalid email or password' });

  const unauthenticatedIdentityList = await fetch(`${baseUrl}/auth/identities`);
  assert.equal(unauthenticatedIdentityList.status, 401);
});
