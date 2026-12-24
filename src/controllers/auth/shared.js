function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function requireBodyString(value) {
  return typeof value === 'string' ? value : '';
}

function safeUser(row) {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    phone: row.phone,
    displayName: row.display_name
  };
}

function withTransaction(pool, handler) {
  return async (...args) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await handler(client, ...args);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
}

function isUniqueViolation(error) {
  return Boolean(error && error.code === '23505');
}

module.exports = {
  asyncRoute,
  isUniqueViolation,
  requireBodyString,
  safeUser,
  withTransaction
};
