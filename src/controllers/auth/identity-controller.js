async function list(pool, req, res) {
  const result = await pool.query(
    `SELECT provider, created_at, verified_at FROM auth_identities
     WHERE user_id = $1 ORDER BY created_at`,
    [req.auth.userId]
  );
  res.json({ identities: result.rows });
}

module.exports = { list };
