const jwt = require('jsonwebtoken');
const { HttpError } = require('../errors');

function createAuthenticationMiddleware(config) {
  function requireAuth(req, _res, next) {
    const authorization = req.get('authorization') || '';
    const match = authorization.match(/^Bearer ([^\s]+)$/i);
    if (!match) return next(new HttpError(401, 'Authentication required'));
    try {
      const claims = jwt.verify(match[1], config.accessSecret, { algorithms: ['HS256'] });
      if (claims.use !== 'access' || !claims.sub || !claims.sid) {
        throw new Error('Invalid access token claims');
      }
      req.auth = { userId: claims.sub, sessionId: claims.sid };
      return next();
    } catch {
      return next(new HttpError(401, 'Invalid or expired access token'));
    }
  }

  function optionalAuth(req, res, next) {
    if (!req.get('authorization')) return next();
    return requireAuth(req, res, next);
  }

  return { optionalAuth, requireAuth };
}

module.exports = { createAuthenticationMiddleware };
