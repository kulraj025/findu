# FindU: campus lost and found

A calm, guest-friendly lost-and-found service. Backend: Node.js and Express with managed PostgreSQL (in-process PGlite for local/dev only). Frontend: plain HTML, CSS and JavaScript — no framework, CDN, external font or external image. `public/index.html` is self-contained: the CSS and app JavaScript are inlined from the editable sources. Deployment is via Vercel Functions; static files are served from `public/` by Vercel.

See [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md) for exact setup, environment variables, migrations, cron configuration, staging verification and the items that still block a production-readiness claim.

The code implements UC1–UC7, FR-1–FR-9 and BR-1–BR-4 from the course report, plus a carefully scoped guest experience.

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm start          # http://localhost:3100 by default; uses in-process PGlite
npm test           # 71 tests (API, guest access, privacy, security, admin control, seed data, UI/design, Vercel gates)
```

Copy `.env.example` to `.env` and fill in the values. The app loads it with `dotenv`.
Local/dev uses an in-memory PGlite database and clearly marked sample records seeded by `npm run seed:local`. No SQLite file or local `uploads/` directory is used. Managed databases and Vercel Blob are configured only through environment variables.

## What changed for real users

- **Guest-first home:** a light-by-default, mobile-first dashboard with a calm search hero, real database counts, a status guide, and two clear starting actions — “I lost something” and “I found something”.
- **Standard interface controls:** custom searchable dropdowns, custom calendars, focus-trapped dialogs, inline SVG artwork, keyboard shortcuts in claim review, loading states, toasts, reduced-motion support, and a mobile drawer/tab bar. Native selects and date inputs are not used.
- **Control Desk:** one unified admin surface with Overview, Claims, Handover, Items, Guest links, Users, Settings and Audit tabs. Roles are database-backed and changed only by an admin; the current localhost bootstrap admin is `admin@deu.ac.kr`.
- **Public browsing:** guests can search without an account. Active real statuses are visible (“under review”, “approved · handover pending”, “returned”), while reporter identity, contact details and proof answers stay private. Archived records remain in the staff/claim record view.
- **Demo labelling:** seeded example listings are marked as examples, not presented as real reports.
- **Guest reports:** a guest can save a report without signing in. An optional email enables a private confirmation link; ongoing updates appear on the private page.
- **Guest claims:** a guest can start a claim only where email confirmation is available. Staff never see it until the guest confirms control of the address.
- **Revocable access:** each guest report/claim gets a 43-character random link stored only as a SHA-256 hash. Revoking stops that page and its updates, but does not erase a decided claim.
- **Honest delivery:** if no email provider is configured, the app says so. It never claims an email was sent.
- **Staff review:** verifies proof answers, sees only confirmed guest claims, requires an override reason to approve a mismatched answer, and records handovers.
- **Auditable control:** decisions, handovers, role changes, link revocations, archive runs and settings edits are recorded with actor and timestamp.
- **Help and Privacy pages:** explain what is public, what is private, and what still awaits owner confirmation. Desk location/hours/contact are marked placeholders until an admin enters confirmed details.

## Guest journey

1. Open `http://localhost:3100`.
2. Choose **I lost something** or **I found something**.
3. Fill the short form. A general area is enough; do not include private contact details.
4. Optionally add an email for updates.
5. After saving, copy the private link shown on screen. It is the only way back if you did not add email.
6. If email is configured, use the link in the message (or the 6-digit code) to confirm. Updates then appear on the private page. A claim is not sent to staff until this step succeeds.
7. Use **Revoke this link** on that page to stop future access and updates.

`GET /api/public/items` and `GET /api/public/items/:id` power public browsing.
`POST /api/guest/reports`, `POST /api/guest/claims` and `/api/guest/access/:token` power the guest flows.

## Email setup (optional but required for updates)

Guest reports work without email. Updates and guest claims require a working provider; guest claim creation is refused with `503` when email confirmation is impossible.

Add to `.env`:

```env
EMAIL_PROVIDER=resend
RESEND_API_KEY=your-resend-api-key
EMAIL_FROM=findu@your-verified-domain.edu
EMAIL_FROM_NAME=FindU
```

`EMAIL_PROVIDER=brevo` with `BREVO_API_KEY` is still supported for existing installations.

Without a configured provider and sender, `POST /api/guest/reports` still saves the report and returns `emailSent: false`, `delivery: "not_configured"`. The browser clearly says no email was sent.

For local development only, `EMAIL_DEV_MODE=true` shows a 6-digit code on screen instead of sending email. It is refused in production. It never claims delivery.

## Public preview (tunnel)

A quick Cloudflare URL is temporary, so it must not reuse the `localhost` Google callback. For a public preview, keep the link guest-only:

```bash
PUBLIC_URL=https://your-tunnel.trycloudflare.com \
MOCK_SSO=false \
EMAIL_DEV_MODE=false \
GOOGLE_CLIENT_ID= \
GOOGLE_CLIENT_SECRET= \
npm start
```

Guest browsing and reporting work. Guest claims are refused until real email delivery is configured, and sign-in is unavailable on that link. Use `http://localhost:3100` for Google, demo sign-in, and staff-review testing. Never leave `EMAIL_DEV_MODE=true` on a public URL — the code is shown on screen, so it cannot prove email control.

## Google sign-in (OAuth 2.0)

The server uses the Authorization Code flow. Secrets stay on the server; the browser receives an HttpOnly cookie.

1. Google Cloud Console → **APIs & Services → Credentials** → your OAuth client.
2. Add the Authorized redirect URI:

   ```text
   http://localhost:3100/api/auth/google/callback
   ```

   Add the production URI too when deploying.

3. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Keep `MOCK_SSO=true` locally for the course demo. Production refuses to start with it enabled.
5. Keep `GOOGLE_ALLOW_ANY_DOMAIN=false` in production to enforce `@deu.ac.kr`.

## Demo accounts (mock sign-in, local only)

| Email | Role |
|---|---|
| minji@deu.ac.kr, jun@deu.ac.kr | student |
| staff@deu.ac.kr | desk staff |
| admin@deu.ac.kr | admin |

Any other `@deu.ac.kr` address signs in as a new student in local demo mode.

### Five-minute demo path

1. Sign in as `jun@deu.ac.kr`, report a found item with a question and its answer.
2. Sign in as `minji@deu.ac.kr`, browse, open the item and claim it.
3. Sign in as `staff@deu.ac.kr`, open **Control Desk**, use the **Claims** tab to compare answers and approve, then the **Handover** tab to record the handover.
4. Back as Minji, open **My claims**. The status reads “Approved · handover pending”; pickup details are still awaiting owner confirmation. The finder’s contact is only visible after approval.

## Structure

```text
server/
  index.js        app setup, security headers, CSRF guard, rate limits, static files
  config.js       settings and production safety checks
  db.js           schema, additive migrations, seed data
  auth.js         Google OAuth 2.0, local mock SSO, revocable cookie sessions
  guest.js        capability tokens, verification, revocation
  email.js        optional Brevo delivery (honest failure reporting)
  upload.js       image validation and safe file names
  itemCreate.js   shared report validation and insert
  services.js     visibility, matching, notifications, archive
  audit.js        staff/admin action log
  routes/         public.js, guest.js, items.js, claims.js, notifications.js, admin.js
public/           index.html, style.css, app.js, logo.svg
tests/            api.test.js, guest.test.js, security.test.js, admin-control.test.js
```

## API summary

All cookie-authenticated writes require `X-Requested-With: FindU`. API clients may use `Authorization: Bearer <token>` instead.

| Method and path | Who | Purpose |
|---|---|---|
| POST /api/auth/login | local demo | Sign in with a university email |
| GET /api/auth/providers | anyone | Available providers |
| GET /api/auth/google, /callback | anyone | Google OAuth 2.0 flow |
| GET /api/auth/me, POST /api/auth/logout | signed in | Session info / revoke all sessions |
| GET /api/public/settings | anyone | Four safe display values: desk location, hours, contact, home notice |
| GET /api/public/stats | anyone | Real aggregate counts and recent returns; demo rows excluded, no private fields |
| GET /api/public/items, /items/:id | anyone | Public active listings with real status, private fields removed |
| POST /api/guest/reports | guest | Save a report, get a private link |
| POST /api/guest/claims | guest | Start a claim (refused without email; hidden until confirmed) |
| GET /api/guest/access/:token | link holder | Private report/claim page and updates |
| POST /api/guest/access/:token/verify | link holder | Confirm code or email link |
| POST /api/guest/access/:token/updates/read | link holder | Mark updates read |
| POST /api/guest/access/:token/revoke | link holder | Disable the link |
| GET /api/items, /items/:id | signed in | Private listing/detail view |
| POST /api/items | signed in | Report lost or found, returns matches |
| POST /api/items/:id/claims | student | Claim with a proof answer |
| GET /api/claims | student/staff | Own claims / review queue |
| POST /api/claims/:id/decision | staff, admin | Approve or reject |
| POST /api/claims/:id/handover | staff, admin | Record handover |
| GET /api/notifications, POST /read-all | signed in | Alerts |
| GET /api/admin/stats | staff, admin | Metrics behind the overview |
| POST /api/admin/archive | admin | Archive expired listings |
| GET /api/admin/links, POST /api/admin/links/:id/revoke | staff, admin | List/revoke private links without returning hashes |
| GET /api/admin/audit | staff, admin | Recent audited control actions |
| GET /api/admin/users, POST /api/admin/users/:id/role | admin | View accounts, change roles (revokes sessions) |
| GET /api/admin/settings, PUT /api/admin/settings | staff/admin, admin | Read/update the four public display values |

## Security notes

- Sessions are HttpOnly, SameSite=Lax cookies; in production they are Secure. The browser no longer stores the JWT in localStorage.
- Each session has a version; logout increments it and invalidates every copied cookie/token.
- Cookie-authenticated writes require a custom header in addition to SameSite, reducing CSRF risk.
- Google ID tokens must be verified and `email_verified === true`; production rejects `GOOGLE_ALLOW_ANY_DOMAIN=true`.
- Mock sign-in is refused in production.
- Guest links use 43-character random tokens stored as hashes; verification codes are hashed, expire after 30 minutes, and are cleared after five bad tries.
- Unverified guest claims are invisible to staff. Revoking a link after approval does not hide the decided claim from staff.
- Guests cannot approve claims or see hidden answers. Approving a mismatched answer requires a recorded override reason.
- Private `/guest/:token` pages are served with `no-store` and `noindex`; the API sends `Cache-Control: no-store`.
- The expected proof answer is never in public API responses. Rejection notes are not echoed to claimants.
- Admin link lists never return token or verification-code hashes. Role changes increment session version so copied tokens stop working.
- Control Desk actions are written to an audit log with actor, timestamp and reason where applicable.
- Uploads check JPEG/PNG magic bytes and use random file names.

This is safer than the original course demo, but it is **not** a declaration of production security. HTTPS, secrets, provider configuration, backups, retention policies and operational controls must still be reviewed.

## Before going live — owner decisions required

Confirm with the lost-and-found desk / privacy officer:

- Real desk location, opening hours and contact method. Enter only confirmed values in **Control Desk → Settings**; until then the Help view shows placeholders.
- The holding period: `HOLDING_DAYS` currently defaults to 30 days and the schema stores report creation time, not event date. The archive button uses this configured value, not the desk settings form.
- Which staff/admin accounts may change roles, and how that authority is reviewed.
- Who may see proof answers and for how long.
- Data retention and deletion for items, claims, guest links, notifications and uploaded photos.
- Whether `@deu.ac.kr` is the only allowed domain, or which Google accounts should be test users.
- How staff identity is established in production (Google domain, university SSO, or another directory).
- Backup and recovery for `data/findu.db` and `uploads/`.

## Known limits

- Email delivery is optional for reports; without a provider, updates are in-app only and guest claims are refused rather than left unreviewable.
- Matching is a simple category, date and overlapping-area comparison.
- Search is LIKE-based: fine for thousands of items, not millions.
- SQLite is suitable for the current course demo; a multi-instance deployment should move to PostgreSQL.
- The verification-code attempt counter is process-local; multi-instance deployments should move it to the shared store.
- The help/desk details are deliberately placeholders, not invented facts.
