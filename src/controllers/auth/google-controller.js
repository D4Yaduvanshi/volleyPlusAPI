const { HttpError } = require('../../errors');
const { createGoogleAuth } = require('../../services/google-auth');
const { isUniqueViolation, requireBodyString, safeUser, withTransaction } = require('./shared');

function createGoogleController({ pool, config, createSession }) {
  const verifyGoogleIdToken = createGoogleAuth(config);

  async function login(req, res) {
    const profile = await verifyGoogleIdToken(requireBodyString(req.body.idToken));
    const existing = await pool.query(
      `SELECT u.id, u.email, u.username, u.phone, u.display_name
       FROM auth_identities i JOIN users u ON u.id = i.user_id
       WHERE i.provider = 'google' AND i.provider_subject = $1`,
      [profile.subject]
    );
    let user = existing.rows[0];
    if (!user) {
      if (!profile.email) throw new HttpError(401, 'Google account has no usable email address');
      const emailOwner = await pool.query(
        'SELECT id FROM users WHERE lower(email) = $1',
        [profile.email]
      );
      if (emailOwner.rowCount) {
        throw new HttpError(409, 'Email already belongs to an account; sign in and link Google');
      }
      try {
        user = await withTransaction(pool, async (client) => {
          const inserted = await client.query(
            `INSERT INTO users (email, display_name) VALUES ($1, $2)
             RETURNING id, email, username, phone, display_name`,
            [profile.email, profile.displayName]
          );
          await client.query(
            `INSERT INTO auth_identities (user_id, provider, provider_subject, verified_at)
             VALUES ($1, 'google', $2, NOW())`,
            [inserted.rows[0].id, profile.subject]
          );
          return inserted.rows[0];
        })();
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new HttpError(409, 'Account already exists; sign in and link Google');
        }
        throw error;
      }
    }
    res.json({ user: safeUser(user), ...await createSession(user.id) });
  }

  async function link(req, res) {
    const profile = await verifyGoogleIdToken(requireBodyString(req.body.idToken));
    const linked = await pool.query(
      `SELECT user_id FROM auth_identities
       WHERE provider = 'google' AND provider_subject = $1`,
      [profile.subject]
    );
    if (linked.rowCount && linked.rows[0].user_id !== req.auth.userId) {
      throw new HttpError(409, 'Google account is linked to another user');
    }
    if (!linked.rowCount) {
      try {
        await pool.query(
          `INSERT INTO auth_identities (user_id, provider, provider_subject, verified_at)
           VALUES ($1, 'google', $2, NOW())`,
          [req.auth.userId, profile.subject]
        );
      } catch (error) {
        if (isUniqueViolation(error)) throw new HttpError(409, 'Google account is linked to another user');
        throw error;
      }
    }
    res.json({ linked: true });
  }

  return { link, login };
}

module.exports = { createGoogleController };
