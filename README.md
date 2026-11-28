# FindU: campus lost and found

Backend (Node.js, Express, SQLite) and frontend (plain HTML, CSS, JavaScript) for the Requirements Engineering group project.
The code implements the requirements in the project report: use cases UC1 to UC7, functional requirements FR-1 to FR-9, business rules BR-1 to BR-4 and the privacy and quality targets.

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm start          # http://localhost:3000
npm test           # 9 end-to-end tests of the API
```

Copy `.env.example` to `.env` and fill in the values. The app loads it with `dotenv`.
The database file is created in `data/` on first start, with demo accounts and three demo items.

### Google sign-in (OAuth 2.0)

The server uses the Authorization Code flow. Secrets stay on the server; the browser receives
only an HttpOnly session cookie.

1. In Google Cloud Console → **APIs & Services → Credentials**, open the OAuth client.
2. Add this **Authorized redirect URI**:

   ```text
   http://localhost:3100/api/auth/google/callback
   ```

   Add the production URI too when deploying, e.g. `https://your-domain/api/auth/google/callback`.
3. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Keep `MOCK_SSO=true` locally if you want the course demo too. Set it to `false` in production.
5. Keep `GOOGLE_ALLOW_ANY_DOMAIN=false` in production to enforce `@deu.ac.kr`. For local testing
   with a personal Google account, set `GOOGLE_ALLOW_ANY_DOMAIN=true`.

Endpoints: `GET /api/auth/google` starts sign-in, `GET /api/auth/google/callback` completes it,
`GET /api/auth/providers` reports available providers, `POST /api/auth/logout` clears the cookie.

### Demo accounts (mock SSO)

| Email | Role |
|---|---|
| minji@deu.ac.kr, jun@deu.ac.kr | student |
| staff@deu.ac.kr | desk staff |
| admin@deu.ac.kr | admin (also archives expired items) |

Any other `@deu.ac.kr` address signs in as a new student.

### Five-minute demo path

1. Sign in as `jun@deu.ac.kr`, open Report, post a found item with a question and its answer.
2. Sign in as `minji@deu.ac.kr`, search for it, press Claim, answer the question.
3. Sign in as `staff@deu.ac.kr`, open Desk, compare the answers, approve, then record the handover.
4. Back as Minji, open Alerts to see the updates. The finder’s contact is now visible.

## Structure

```
server/
  index.js        app setup, security headers, rate limits, static files, daily archive job
  config.js       constants and settings (holding period, categories)
  db.js           SQLite schema, indexes, seed data
  auth.js         mock SSO + Google OAuth 2.0, session cookie, role checks
  services.js     item visibility and masking, matching, notifications, archive
  util.js         validation and masking helpers
  routes/         items.js, claims.js, notifications.js, admin.js
public/           index.html, style.css, app.js (the whole frontend)
tests/api.test.js end-to-end tests
```

## API

All routes except login need `Authorization: Bearer <token>`.

| Method and path | Who | Purpose | Requirement |
|---|---|---|---|
| POST /api/auth/login | anyone | Sign in with a university email | FR-9 |
| GET /api/auth/me | signed in | Current user | FR-9 |
| GET /api/items?q&category&type&status&from&to | signed in | Search and browse | FR-3, UC3 |
| GET /api/items/:id | signed in | Item details, contact masked | BR-3, NFR-4 |
| POST /api/items (multipart, optional photo) | signed in | Report lost or post found, returns matches | FR-1, FR-2, FR-4 |
| POST /api/items/:id/claims | student | Claim with an answer | FR-5, UC4 |
| GET /api/claims?decision= | staff sees all, student sees own | Review list | FR-6 |
| POST /api/claims/:id/decision | staff, admin | Approve, or reject with a reason | FR-6, BR-2 |
| POST /api/claims/:id/handover | staff, admin | Record handover, item becomes Returned | FR-7, BR-4 |
| GET /api/notifications, POST /api/notifications/read-all | signed in | Alerts | UC7 |
| POST /api/admin/archive | admin | Archive expired found items | FR-8, BR-1 |
| GET /api/admin/stats | staff, admin | Return rate and days to return | BO-1, BO-2 |

Item states: Lost or Found, Claim Pending, Claimed, Returned, Archived (see the state diagram in the report).

## How requirements show up in the code

- **BR-1, FR-8:** `archiveExpired()` in `services.js`, run daily and through the admin endpoint. The period comes from `HOLDING_DAYS`.
- **BR-2, FR-6:** only staff can approve or reject, and a rejection needs a reason.
- **BR-3, NFR-4:** `shapeItem()` masks the reporter’s email unless the viewer is staff or a party of an approved claim. The expected answer is never sent to students.
- **FR-4:** `runMatching()` compares category and overlapping location, then notifies the owner of the lost report.
- **NFR-1:** indexes on status, category and type. Measure with 5,000 rows before claiming the 2 second target.
- **NFR-3:** no passwords are stored. Sessions are signed tokens that expire after 8 hours.

## Replace the mock SSO before real use

`POST /api/auth/login` in `server/auth.js` trusts any `@deu.ac.kr` address, which is only acceptable for a demo.
For production, set `MOCK_SSO=false` and implement the university login (OIDC or SAML) in that route: verify the identity provider’s response, find or create the user by `sso_id`, then issue the same session token.
Ask the IT department which protocol the university provides.

## Before going live

- Set a strong `JWT_SECRET` and `NODE_ENV=production`, and serve the site over HTTPS.
- Confirm the 30 day holding period and the privacy rules with the office and the privacy officer (PIPA).
- Back up `data/findu.db` and the `uploads/` folder, and decide how long personal data is kept.
- Moving from SQLite to PostgreSQL is a change inside `db.js` and the SQL in the routes. The tables follow the data dictionary.

## Known limits

- The frontend was written to run in a browser but has no automated tests. Click through the demo path above after any change.
- Notifications appear inside the site only. Email or push needs a mail service (an external interface in the report).
- Matching is a simple category and location comparison. Improve it after real data exists.
- Search is LIKE-based, which is fine for thousands of items, not millions.
