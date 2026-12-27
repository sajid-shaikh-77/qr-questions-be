# Password recovery API

The password reset endpoints operate on existing `Admin` accounts and are mounted under `/api/auth`.
They return reset links by email; they never return reset tokens in an API response.

## Setup

1. Copy `.env.example` to `.env` and set `MONGO_URI` to the MongoDB connection-string base. The existing connection code appends the database name `qr`; do not include a database path or query string in `MONGO_URI`.
2. Set the three random secrets to different values generated with a cryptographically secure password generator. `RATE_LIMIT_HASH_SECRET` must be at least 32 characters.
3. Configure SMTP. The example uses Resend's SMTP service:
   - Create a Resend account and verify a sender domain.
   - Create an API key.
   - Set `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=465`, `SMTP_USER=resend`, and `SMTP_PASSWORD` to the API key.
   - Set `SMTP_FROM` to a sender address on the verified domain.
   - Resend's free transactional-email plan is subject to its current daily and monthly limits. Check [Resend pricing](https://resend.com/pricing).
4. Set `FRONTEND_RESET_URL` to the frontend page that accepts the `token` query parameter and calls the validate/reset endpoints. Production URLs must use HTTPS.
   Set `CORS_ORIGIN` to the exact frontend origin; do not use `*` with credentialed CORS.
5. If the service runs behind a reverse proxy, set `TRUST_PROXY_HOPS` to the exact number of trusted proxy hops so Express can identify client IPs correctly. Do not trust arbitrary forwarded headers.
6. Install and run:

   ```sh
   npm install
   npm run dev
   ```

On startup/first use, Mongoose creates the indexes for the Mongo-backed rate-limit records. Expired records are removed by MongoDB's TTL index. The reset hash is stored on the same admin document as the password and refresh token, allowing a single atomic MongoDB update to consume the token, change the password, clear the refresh token, and advance the session version.

## Endpoints

All JSON request bodies use `Content-Type: application/json`.

### Request a reset

`POST /api/auth/forgot-password`

```json
{ "email": "admin@example.com" }
```

For either an existing or unknown email, a successful request returns HTTP `202` with the same response:

```json
{
  "success": true,
  "message": "If an account exists for that email, a password reset link will be sent."
}
```

Limits: 20 requests per IP and 3 requests per normalized email per 15 minutes. A request to an unknown account does not send email or alter an account.

### Validate a reset token

`GET /api/auth/reset-password/validate?token=<token>`

Valid response:

```json
{
  "success": true,
  "data": { "valid": true },
  "message": "Reset link is valid"
}
```

An invalid, expired, or consumed token returns HTTP `400` with `Reset link is invalid or expired`. Validation does not consume the token. Responses include `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

Limit: 30 requests per IP per 15 minutes.

### Set a new password

`POST /api/auth/reset-password`

```json
{
  "token": "<token-from-reset-email>",
  "newPassword": "a-long-unique-passphrase",
  "confirmPassword": "a-long-unique-passphrase"
}
```

Passwords must be at least 12 characters and no more than 72 UTF-8 bytes (bcrypt's input limit). The token is single-use and expires after 20 minutes. The endpoint hashes the password with bcrypt and atomically consumes the token while clearing the refresh token and incrementing the account's session version. The user must sign in again.

Limit: 10 requests per IP per 15 minutes.

After a successful reset, an email notification is sent to the account address. Neither notification email includes the new password.

## Security and operations

- Reset tokens contain 256 bits of cryptographic randomness. Only their SHA-256 digest is stored in MongoDB.
- Issuing a new reset replaces any previous reset token for that account.
- Rate-limit identifiers are HMACed before persistence. Rate-limit writes fail closed if MongoDB is unavailable.
- The email transport does not enable Nodemailer's file or URL access. SMTP failures are logged with event/error codes only; reset tokens and message contents are not logged.
- Redact the `token` query parameter from reverse-proxy, CDN, hosting-platform, and analytics logs for the validation endpoint. Do not cache these requests or load third-party content on the reset page.
- The `AuthRateLimit` collection uses TTL cleanup, which MongoDB runs asynchronously. Enforcement uses explicit fixed time windows, not TTL timing.
- Existing access JWTs include a session version. The auth middleware checks it against the current admin record; resetting a password advances the version and invalidates prior access tokens as well as clearing the stored refresh token.
- Use a frontend reset page that does not load third-party resources while a token is in the URL, avoids logging the URL, and removes the token from browser history after reading it.

## Requests with curl

```sh
curl -X POST http://localhost:8000/api/auth/forgot-password \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com"}'

curl "http://localhost:8000/api/auth/reset-password/validate?token=TOKEN_FROM_EMAIL"

curl -X POST http://localhost:8000/api/auth/reset-password \
  -H "Content-Type: application/json" \
  -d '{"token":"TOKEN_FROM_EMAIL","newPassword":"a-long-unique-passphrase","confirmPassword":"a-long-unique-passphrase"}'
```

## Tests

```sh
npm test
npm run test:unit
npm run test:integration
```

Integration tests run against an ephemeral MongoDB instance using `mongodb-memory-server`; its first run may download a MongoDB server binary.
On Windows, install the current Microsoft Visual C++ Redistributable required by the downloaded MongoDB server binary, or set `MONGOMS_SYSTEM_BINARY` to a compatible local `mongod` executable.

## Dependencies and references

- Runtime: existing Express, Mongoose, and bcrypt dependencies; Nodemailer for SMTP delivery; Zod for request validation.
- Tests: Supertest for HTTP integration coverage and `mongodb-memory-server` for isolated MongoDB-backed tests. Rate limiting uses a MongoDB collection and TTL index rather than a process-local memory store.
- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [Node.js crypto documentation](https://nodejs.org/api/crypto.html)
- [MongoDB atomicity and transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)
- [Mongoose atomic `findOneAndUpdate()`](https://mongoosejs.com/docs/tutorials/findoneandupdate.html)
- [Nodemailer SMTP transport](https://nodemailer.com/smtp)
- [Resend SMTP setup](https://resend.com/docs/send-with-smtp)
