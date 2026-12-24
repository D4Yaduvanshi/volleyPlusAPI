const { OAuth2Client } = require('google-auth-library');
const { HttpError } = require('../errors');
const { normalizeEmail } = require('../auth-helpers');

function createGoogleAuth(config) {
  const client = new OAuth2Client();

  return async function verifyGoogleIdToken(idToken) {
    if (!config.googleClientIds.length) {
      throw new HttpError(503, 'Google sign-in is not configured');
    }
    if (!idToken || idToken.length > 8192) {
      throw new HttpError(400, 'A valid Google ID token is required');
    }
    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken,
        audience: config.googleClientIds
      });
      payload = ticket.getPayload();
    } catch {
      throw new HttpError(401, 'Invalid Google ID token');
    }
    if (!payload || !payload.sub || payload.email_verified !== true) {
      throw new HttpError(401, 'Google account must have a verified email');
    }
    return {
      subject: payload.sub,
      email: normalizeEmail(payload.email),
      displayName: typeof payload.name === 'string' ? payload.name.slice(0, 100) : null
    };
  };
}

module.exports = { createGoogleAuth };
