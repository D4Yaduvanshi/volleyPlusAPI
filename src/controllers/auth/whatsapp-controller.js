const crypto = require('node:crypto');
const { HttpError } = require('../../errors');
const {
  hashOtp,
  matchesOtp,
  normalizePhone
} = require('../../auth-helpers');
const { requireBodyString, safeUser, withTransaction } = require('./shared');

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_SENDS_PER_PHONE_PER_HOUR = 3;

function createWhatsAppController({ pool, config, whatsAppService, createSession }) {
  async function sendOtp(req, res) {
    if (!whatsAppService.isConfigured()) {
      throw new HttpError(503, 'WhatsApp OTP is not configured');
    }
    const phone = normalizePhone(req.body.phone);
    if (!phone) throw new HttpError(400, 'Phone number must be in E.164 format');

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const codeHash = hashOtp(phone, code, config.otpSecret);
    await withTransaction(pool, async (client) => {
      await client.query(
        `DELETE FROM auth_otp_challenges
         WHERE expires_at < NOW() - INTERVAL '1 day'`
      );
      const recent = await client.query(
        `SELECT COUNT(*)::integer AS count FROM auth_otp_challenges
         WHERE phone = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
        [phone]
      );
      if (recent.rows[0].count >= OTP_SENDS_PER_PHONE_PER_HOUR) {
        throw new HttpError(429, 'Too many codes requested for this phone number');
      }
      await client.query(
        `UPDATE auth_otp_challenges SET consumed_at = NOW()
         WHERE phone = $1 AND consumed_at IS NULL`,
        [phone]
      );
      await client.query(
        `INSERT INTO auth_otp_challenges (phone, otp_hash, expires_at)
         VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 minute'))`,
        [phone, codeHash, OTP_TTL_MINUTES]
      );
    })();

    try {
      await whatsAppService.sendOtp(phone, code);
    } catch (error) {
      console.error('WhatsApp OTP delivery failed');
      throw error;
    }
    res.json({ message: 'If this number can receive WhatsApp messages, a code has been sent.' });
  }

  async function verifyOtp(req, res) {
    const phone = normalizePhone(req.body.phone);
    const code = requireBodyString(req.body.code);
    if (!phone || !/^\d{6}$/.test(code)) {
      throw new HttpError(400, 'Valid E.164 phone number and 6-digit code are required');
    }

    let outcome;
    try {
      outcome = await withTransaction(pool, async (client) => {
        const challengeResult = await client.query(
          `SELECT id, otp_hash, expires_at, attempts FROM auth_otp_challenges
           WHERE phone = $1 AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [phone]
        );
        const challenge = challengeResult.rows[0];
        if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS
          || new Date(challenge.expires_at) <= new Date()) {
          if (challenge) {
            await client.query(
              'UPDATE auth_otp_challenges SET consumed_at = NOW() WHERE id = $1',
              [challenge.id]
            );
          }
          return { error: 'Invalid or expired verification code', status: 401 };
        }
        if (!matchesOtp(phone, code, challenge.otp_hash, config.otpSecret)) {
          await client.query(
            `UPDATE auth_otp_challenges
             SET attempts = attempts + 1,
                 consumed_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE consumed_at END
             WHERE id = $1`,
            [challenge.id, OTP_MAX_ATTEMPTS]
          );
          return { error: 'Invalid or expired verification code', status: 401 };
        }
        await client.query(
          'UPDATE auth_otp_challenges SET consumed_at = NOW() WHERE id = $1',
          [challenge.id]
        );

        const identity = await client.query(
          `SELECT u.id, u.email, u.username, u.phone, u.display_name
           FROM auth_identities i JOIN users u ON u.id = i.user_id
           WHERE i.provider = 'whatsapp' AND i.provider_subject = $1`,
          [phone]
        );
        let user = identity.rows[0];
        if (req.auth && user && user.id !== req.auth.userId) {
          return { error: 'Phone number is linked to another user', status: 409 };
        }
        if (req.auth) {
          const currentUser = await client.query(
            'SELECT id, email, username, phone, display_name FROM users WHERE id = $1 FOR UPDATE',
            [req.auth.userId]
          );
          user = currentUser.rows[0];
          if (!user) return { error: 'User account not found', status: 404 };
          if (user.phone && user.phone !== phone) {
            return { error: 'Another phone number is already linked', status: 409 };
          }
          await client.query('UPDATE users SET phone = $1 WHERE id = $2', [phone, user.id]);
          if (!identity.rowCount) {
            await client.query(
              `INSERT INTO auth_identities (user_id, provider, provider_subject, verified_at)
               VALUES ($1, 'whatsapp', $2, NOW())`,
              [user.id, phone]
            );
          }
          user.phone = phone;
        } else if (!user) {
          const inserted = await client.query(
            'INSERT INTO users (phone) VALUES ($1) RETURNING id, email, username, phone, display_name',
            [phone]
          );
          user = inserted.rows[0];
          await client.query(
            `INSERT INTO auth_identities (user_id, provider, provider_subject, verified_at)
             VALUES ($1, 'whatsapp', $2, NOW())`,
            [user.id, phone]
          );
        }
        return { user };
      })();
    } catch (error) {
      if (error.code === '23505') {
        throw new HttpError(409, 'Phone number is already linked to an account');
      }
      throw error;
    }

    if (outcome.error) throw new HttpError(outcome.status, outcome.error);
    res.json({ user: safeUser(outcome.user), ...await createSession(outcome.user.id) });
  }

  return { sendOtp, verifyOtp };
}

module.exports = { createWhatsAppController };
