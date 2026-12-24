const { requireBodyString } = require('./shared');

function createSessionController({ pool, rotateSession }) {
  async function refresh(req, res) {
    res.json(await rotateSession(requireBodyString(req.body.refreshToken)));
  }

  async function logout(req, res) {
    await pool.query(
      `UPDATE auth_sessions SET revoked_at = NOW()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [req.auth.sessionId, req.auth.userId]
    );
    res.status(204).end();
  }

  return { logout, refresh };
}

module.exports = { createSessionController };
