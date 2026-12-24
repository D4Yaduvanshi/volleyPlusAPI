const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { HttpError } = require('../../errors');
const {
  isValidPassword,
  normalizeEmail,
  normalizeUsername
} = require('../../auth-helpers');
const {
  isUniqueViolation,
  requireBodyString,
  safeUser,
  withTransaction
} = require('./shared');

function createPasswordController({ pool, createSession }) {
  const dummyPasswordHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

  async function register(req, res) {
    const email = normalizeEmail(req.body.email);
    const username = normalizeUsername(req.body.username);
    const password = requireBodyString(req.body.password);
    const displayName = typeof req.body.displayName === 'string'
      ? req.body.displayName.trim().slice(0, 100) || null
      : null;
    if ((!email && !username) || (req.body.email && !email)
      || (req.body.username && !username) || !isValidPassword(password)) {
      throw new HttpError(400, 'Provide a valid email or username and a password (12-72 bytes)');
    }

    let user;
    try {
      user = await withTransaction(pool, async (client) => {
        const inserted = await client.query(
          `INSERT INTO users (email, username, display_name) VALUES ($1, $2, $3)
           RETURNING id, email, username, phone, display_name`,
          [email, username, displayName]
        );
        const passwordHash = await bcrypt.hash(password, 12);
        for (const identifier of [email, username].filter(Boolean)) {
          await client.query(
            `INSERT INTO auth_identities (user_id, provider, provider_subject, password_hash)
             VALUES ($1, 'password', $2, $3)`,
            [inserted.rows[0].id, identifier, passwordHash]
          );
        }
        return inserted.rows[0];
      })();
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, 'An account with this email already exists');
      throw error;
    }
    res.status(201).json({ user: safeUser(user), ...await createSession(user.id) });
  }

  async function login(req, res) {
    const identifier = normalizeEmail(req.body.identifier)
      || normalizeUsername(req.body.identifier)
      || normalizeEmail(req.body.email)
      || normalizeUsername(req.body.email)
      || normalizeUsername(req.body.username);
    const password = requireBodyString(req.body.password);
    if (!identifier || !password || Buffer.byteLength(password, 'utf8') > 72) {
      throw new HttpError(400, 'Valid email or username and password are required');
    }
    const result = await pool.query(
      `SELECT u.id, u.email, u.username, u.phone, u.display_name, i.password_hash
       FROM auth_identities i JOIN users u ON u.id = i.user_id
       WHERE i.provider = 'password' AND i.provider_subject = $1`,
      [identifier]
    );
    const storedHash = result.rows[0]?.password_hash || dummyPasswordHash;
    const passwordMatches = await bcrypt.compare(password, storedHash);
    if (!result.rowCount || !passwordMatches) {
      throw new HttpError(401, 'Invalid email or password');
    }
    const user = result.rows[0];
    res.json({ user: safeUser(user), ...await createSession(user.id) });
  }

  async function link(req, res) {
    const email = normalizeEmail(req.body.email);
    const username = normalizeUsername(req.body.username);
    const password = requireBodyString(req.body.password);
    if ((!email && !username) || (req.body.email && !email)
      || (req.body.username && !username) || !isValidPassword(password)) {
      throw new HttpError(400, 'Provide a valid email or username and a password (12-72 bytes)');
    }
    try {
      await withTransaction(pool, async (client) => {
        const account = await client.query(
          'SELECT email, username FROM users WHERE id = $1 FOR UPDATE',
          [req.auth.userId]
        );
        if (!account.rowCount) throw new HttpError(404, 'User account not found');
        if (email && account.rows[0].email && account.rows[0].email !== email) {
          throw new HttpError(409, 'Another email address is already associated with this account');
        }
        if (username && account.rows[0].username && account.rows[0].username !== username) {
          throw new HttpError(409, 'Another username is already associated with this account');
        }
        await client.query(
          `UPDATE users SET email = COALESCE(email, $1),
             username = COALESCE(username, $2) WHERE id = $3`,
          [email, username, req.auth.userId]
        );
        const passwordHash = await bcrypt.hash(password, 12);
        for (const identifier of [email, username].filter(Boolean)) {
          await client.query(
            `INSERT INTO auth_identities (user_id, provider, provider_subject, password_hash)
             VALUES ($1, 'password', $2, $3)`,
            [req.auth.userId, identifier, passwordHash]
          );
        }
      })();
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, 'Email or password login is already linked');
      throw error;
    }
    res.status(201).json({ linked: true });
  }

  return { link, login, register };
}

module.exports = { createPasswordController };
