const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { createAuthenticationMiddleware } = require('../middleware/authentication');
const {
  createGoogleController
} = require('../controllers/auth/google-controller');
const { list } = require('../controllers/auth/identity-controller');
const {
  createPasswordController
} = require('../controllers/auth/password-controller');
const {
  createSessionController
} = require('../controllers/auth/session-controller');
const { asyncRoute } = require('../controllers/auth/shared');
const {
  createWhatsAppController
} = require('../controllers/auth/whatsapp-controller');
const { createSessionService } = require('../services/session-service');
const { createWhatsAppService } = require('../services/whatsapp');

function createAuthRouter({ pool, config }) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = createAuthenticationMiddleware(config);
  const { createSession, rotateSession } = createSessionService(pool, config);
  const whatsAppService = createWhatsAppService(config);
  const password = createPasswordController({ pool, createSession });
  const google = createGoogleController({ pool, config, createSession });
  const whatsApp = createWhatsAppController({
    pool,
    config,
    whatsAppService,
    createSession
  });
  const sessions = createSessionController({ pool, rotateSession });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });
  const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });

  router.post('/register', loginLimiter, asyncRoute(password.register));
  router.post('/login', loginLimiter, asyncRoute(password.login));
  router.post('/google', loginLimiter, asyncRoute(google.login));
  router.post('/identities/google', requireAuth, loginLimiter, asyncRoute(google.link));
  router.post('/identities/password', requireAuth, loginLimiter, asyncRoute(password.link));
  router.get('/identities', requireAuth, asyncRoute((req, res) => list(pool, req, res)));
  router.post('/whatsapp/send-otp', otpLimiter, asyncRoute(whatsApp.sendOtp));
  router.post('/whatsapp/verify-otp', otpLimiter, optionalAuth, asyncRoute(whatsApp.verifyOtp));
  router.post('/refresh', asyncRoute(sessions.refresh));
  router.post('/logout', requireAuth, asyncRoute(sessions.logout));

  return router;
}

module.exports = { createAuthRouter };
