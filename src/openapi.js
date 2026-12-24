module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'VolleyPlus API',
    version: '1.0.0',
    description: 'Mobile authentication API. Google sign-in accepts a Google ID token; it does not use browser redirects.'
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    },
    schemas: {
      Tokens: {
        type: 'object',
        required: ['accessToken', 'refreshToken', 'expiresIn'],
        properties: {
          accessToken: { type: 'string' },
          refreshToken: { type: 'string' },
          expiresIn: { type: 'integer', example: 900 }
        }
      },
      AuthResponse: {
        allOf: [
          { $ref: '#/components/schemas/Tokens' },
          {
            type: 'object',
            required: ['user'],
            properties: { user: { $ref: '#/components/schemas/User' } }
          }
        ]
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', nullable: true },
          username: { type: 'string', nullable: true },
          phone: { type: 'string', nullable: true },
          displayName: { type: 'string', nullable: true }
        }
      }
    }
  },
  paths: {
    '/auth/register': {
      post: {
        summary: 'Register with email or username and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                anyOf: [{ required: ['email'] }, { required: ['username'] }],
                properties: {
                  email: { type: 'string', format: 'email' },
                  username: { type: 'string', minLength: 3, maxLength: 30 },
                  password: { type: 'string', minLength: 12, maxLength: 72 },
                  displayName: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          '201': {
            description: 'Created',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } }
          },
          '409': { description: 'Email or username is already registered' }
        }
      }
    },
    '/auth/login': {
      post: {
        summary: 'Sign in with email or username and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                anyOf: [
                  { required: ['identifier'] },
                  { required: ['email'] },
                  { required: ['username'] }
                ],
                properties: {
                  identifier: { type: 'string', description: 'Email address or username' },
                  email: { type: 'string', description: 'Email; use identifier or username for username sign-in' },
                  username: { type: 'string' },
                  password: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Signed in',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } }
          }
        }
      }
    },
    '/auth/google': {
      post: {
        summary: 'Sign in with a Google ID token (mobile/native flow)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', required: ['idToken'], properties: { idToken: { type: 'string' } } }
            }
          }
        },
        responses: {
          '200': {
            description: 'Signed in',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } }
          },
          '401': { description: 'Invalid Google ID token' }
        }
      }
    },
    '/auth/identities/google': {
      post: {
        summary: 'Link a Google sign-in method to the authenticated user',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', required: ['idToken'], properties: { idToken: { type: 'string' } } }
            }
          }
        },
        responses: { '200': { description: 'Google identity linked' } }
      }
    },
    '/auth/identities/password': {
      post: {
        summary: 'Link email and password to the authenticated user',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                anyOf: [{ required: ['email'] }, { required: ['username'] }],
                properties: {
                  email: { type: 'string', format: 'email' },
                  username: { type: 'string', minLength: 3, maxLength: 30 },
                  password: { type: 'string', minLength: 12, maxLength: 72 }
                }
              }
            }
          }
        },
        responses: { '201': { description: 'Password identity linked' } }
      }
    },
    '/auth/identities': {
      get: {
        summary: 'List sign-in methods linked to the authenticated user',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Linked identities' } }
      }
    },
    '/auth/whatsapp/send-otp': {
      post: {
        summary: 'Send a WhatsApp login code using a Meta-approved message template',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', required: ['phone'], properties: { phone: { type: 'string', example: '+14155552671' } } }
            }
          }
        },
        responses: { '200': { description: 'Code sent' }, '503': { description: 'WhatsApp integration not configured' } }
      }
    },
    '/auth/whatsapp/verify-otp': {
      post: {
        summary: 'Verify a WhatsApp code and sign in, or link the phone when bearer-authenticated',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['phone', 'code'],
                properties: { phone: { type: 'string' }, code: { type: 'string', pattern: '^\\d{6}$' } }
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Verified and signed in',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } }
          }
        }
      }
    },
    '/auth/refresh': {
      post: {
        summary: 'Rotate refresh token and issue a new access token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', required: ['refreshToken'], properties: { refreshToken: { type: 'string' } } }
            }
          }
        },
        responses: { '200': { description: 'Tokens rotated' }, '401': { description: 'Invalid or expired refresh token' } }
      }
    },
    '/auth/logout': {
      post: {
        summary: 'Revoke the current session',
        security: [{ bearerAuth: [] }],
        responses: { '204': { description: 'Session revoked' } }
      }
    }
  }
};
