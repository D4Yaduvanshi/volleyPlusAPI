const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { HttpError } = require('../errors');
const { hashToken } = require('../auth-helpers');

const ACCESS_TTL = '15m';
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

function createSessionService(pool, config) {
  async function createSession(userId) {
    const sessionId = crypto.randomUUID();
    const refreshToken = jwt.sign(
      { sub: userId, sid: sessionId, use: 'refresh' },
      config.refreshSecret,
      { expiresIn: REFRESH_TTL_SECONDS, jwtid: crypto.randomUUID() }
    );
    const accessToken = jwt.sign(
      { sub: userId, sid: sessionId, use: 'access' },
      config.accessSecret,
      { expiresIn: ACCESS_TTL }
    );
    const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);
    await pool.query(
      `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, userId, hashToken(refreshToken), expiresAt]
    );
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS };
  }

  async function rotateSession(refreshToken) {
    let claims;
    try {
      claims = jwt.verify(refreshToken, config.refreshSecret, { algorithms: ['HS256'] });
    } catch {
      throw new HttpError(401, 'Invalid or expired refresh token');
    }
    if (claims.use !== 'refresh' || !claims.sub || !claims.sid) {
      throw new HttpError(401, 'Invalid or expired refresh token');
    }
    const nextRefreshToken = jwt.sign(
      { sub: claims.sub, sid: claims.sid, use: 'refresh' },
      config.refreshSecret,
      { expiresIn: REFRESH_TTL_SECONDS, jwtid: crypto.randomUUID() }
    );
    const nextAccessToken = jwt.sign(
      { sub: claims.sub, sid: claims.sid, use: 'access' },
      config.accessSecret,
      { expiresIn: ACCESS_TTL }
    );
    const result = await pool.query(
      `UPDATE auth_sessions SET refresh_token_hash = $1,
         expires_at = NOW() + ($2 * INTERVAL '1 second')
       WHERE id = $3 AND user_id = $4 AND refresh_token_hash = $5
         AND revoked_at IS NULL AND expires_at > NOW()
       RETURNING id`,
      [hashToken(nextRefreshToken), REFRESH_TTL_SECONDS, claims.sid, claims.sub, hashToken(refreshToken)]
    );
    if (!result.rowCount) throw new HttpError(401, 'Invalid or expired refresh token');
    return {
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      expiresIn: ACCESS_TTL_SECONDS
    };
  }

  return { createSession, rotateSession };
}

module.exports = { createSessionService };
