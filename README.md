# VolleyPlus API

## Run locally

1. Copy `.env.example` to `.env` and set PostgreSQL 13+ connection values.
2. Set `AUTH_ACCESS_SECRET`, `AUTH_REFRESH_SECRET`, and `OTP_HASH_SECRET` to separate random values of at least 32 bytes.
3. Apply the schema once: `psql -h "$DB_HOST" -p "${DB_PORT:-5432}" -U "$DB_USER" -d "$DB_NAME" -f db/migrations/001_auth.sql`.
4. Install locked dependencies and start the API with `npm ci` and `npm start`.

Swagger UI is available at `/docs`; the OpenAPI document is at `/openapi.json`.

## Authentication routes

- `POST /auth/register` and `POST /auth/login` use email or username with a password.
- `POST /auth/google` accepts a Google ID token from the mobile app. Set `GOOGLE_CLIENT_IDS` to the allowed OAuth client IDs; no browser OAuth redirect is used.
- `POST /auth/whatsapp/send-otp` and `POST /auth/whatsapp/verify-otp` implement WhatsApp OTP sign-in. Set the Meta Cloud API values in `.env`, and configure an approved message template with one body text parameter.
- `POST /auth/identities/google` and `POST /auth/identities/password` link login methods to the authenticated account. A bearer-authenticated `POST /auth/whatsapp/verify-otp` links the verified phone number.
- `GET /auth/identities` lists linked methods. `POST /auth/refresh` rotates refresh tokens; `POST /auth/logout` revokes the current refresh session.

Access tokens expire after 15 minutes. Refresh tokens expire after 30 days and are stored hashed and rotated on use. Store both tokens securely in the mobile app; never log them.

Meta WhatsApp Cloud API is not guaranteed to be free. Pricing and test-number limits depend on Meta's current account and message policies.

## Deployment

Configure database credentials and auth secrets as GitHub Actions repository secrets. Set the non-secret Meta template name, language, and Graph API version as repository variables. Google client IDs may be configured as a secret. The deployment workflow passes these values to the container without embedding credentials in workflow commands.

The built-in rate limiter uses in-memory storage; use a shared store if deploying multiple API replicas. Run the SQL migration with a database role that can create tables and indexes before deploying the authentication endpoints.
