# FindU — Vercel deployment runbook

**Status: prepared, not deployed. Not production-ready yet.** This document records the code changes and the exact steps still required. No deploy was performed, no public demo-admin access was enabled, and the local SQLite database and its real records were not modified.

## 1. What was changed

| Concern | Previous local setup | Current Vercel-compatible setup |
|---|---|---|
| Database | SQLite file in `data/` | Managed PostgreSQL via `DATABASE_URL` and versioned migrations in `migrations/`. Tests/local dev use in-process PGlite, never a SQLite file. |
| Images | Local `uploads/` directory + Express static middleware | Vercel Blob with random object keys, public durable URLs, MIME + signature + 2 MB validation. No local disk writes in a deployed instance. |
| Static files | Express static middleware | `public/` is Vercel's `outputDirectory`; `vercel.json` checks the filesystem before the SPA fallback. Express only handles `/api`. |
| Retention | Startup/archive code and runtime timers | Authenticated, idempotent `GET /api/cron/retention` endpoint wired to Vercel Cron. Disabled until the retention policy is confirmed. No startup archive. |
| Sessions/auth | Local demo-friendly cookies | Production cookies are Secure/HttpOnly/SameSite=Lax; JWT secret is required. Mock sign-in is impossible on Vercel. OAuth callback must match the stable HTTPS host. |
| Seed data | Created at startup | Migrations never seed. `npm run seed:local` is explicit and refuses deployed databases. |

All existing API routes and server-side role checks are preserved. Private claim answers, contact details, token hashes, code hashes and guest management links are still excluded from public responses.

## 2. Repository layout added for deployment

- `api/index.js` — Vercel Functions entrypoint; exports the Express app.
- `vercel.json` — build, static output, API rewrite, guest-route rewrite, no-store headers, and Cron schedule.
- `migrations/001_initial.sql` — PostgreSQL schema for users, items, guest links, claims, handovers, notifications, audit, settings and durable `photo_url`.
- `server/db.js` — async PostgreSQL adapter (`pg` Pool for deployments, PGlite for isolated tests/dev).
- `server/upload.js` — Vercel Blob storage adapter with memory-only test driver.
- `server/routes/cron.js` — authenticated cron endpoint.
- `scripts/migrate.js`, `scripts/seed-local.js`, `scripts/migrate-uploads.js`, `scripts/verify-production-data.js`, `scripts/verify-staging.js`.
- `tests/vercel-readiness.test.js` — static deployment gates. Full suite: **71/71 passing**.

## 3. Create separate preview and production resources

Create two independent sets of resources. Do not share a database, Blob store, OAuth client, JWT secret or cron secret between preview and production.

1. **Managed PostgreSQL** (Neon/Vercel Postgres or equivalent). Enable connection pooling and point-in-time recovery/backups. Use one database for preview and one for production.
2. **Vercel Blob store**: one store per environment. Keep the read/write token only in Vercel environment variables.
3. **Google OAuth client**: add both callback URLs in Google Cloud Console, with the correct one per environment:
   - `https://<preview-host>/api/auth/google/callback`
   - `https://<production-domain>/api/auth/google/callback`
   Add the owner-approved test users. `localhost:3100/api/auth/google/callback` stays for local development only.
4. **Resend** account with a verified sending domain and API key for guest claim/report email. `EMAIL_PROVIDER=resend` and `RESEND_API_KEY` are recommended; `EMAIL_PROVIDER=brevo` with `BREVO_API_KEY` remains supported for existing installs. `EMAIL_DEV_MODE` must be absent/false on both deployed environments.
5. **Stable HTTPS domain** for production. `PUBLIC_URL` and `GOOGLE_REDIRECT_URI` must use it.

## 4. Environment variables

Set these in Vercel (Project Settings → Environment Variables), scoped to Preview or Production as appropriate. Do not commit `.env`. `.gitignore` already excludes it.

| Variable | Preview | Production | Notes |
|---|---|---|---|
| `DATABASE_URL` | Required | Required | Managed PostgreSQL connection string. Separate DB per environment. |
| `DB_POOL_MAX` | Optional | Optional | Default 5. |
| `DB_SSL` | Optional | Optional | Default TLS with `rejectUnauthorized: false`; set `false` only for a private non-TLS network. |
| `JWT_SECRET` | Required | Required | `openssl rand -hex 32`. Rotate by invalidating sessions. |
| `BLOB_READ_WRITE_TOKEN` | Required | Required | Vercel Blob token for that environment's store. |
| `STORAGE_DRIVER` | `blob` | `blob` | Anything else is rejected on Vercel. |
| `BLOB_BUCKET_NAME` | Optional | Optional | Default `findu-uploads`; used as the object key prefix. |
| `CRON_SECRET` | Required | Required | `openssl rand -hex 32`. Vercel Cron sends it as `Authorization: Bearer …`. |
| `PUBLIC_URL` | Required | Required | Absolute HTTPS URL used for redirects and callback validation. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Required | Required | Google OAuth credentials. |
| `GOOGLE_REDIRECT_URI` | Required | Required | Must be HTTPS and have the same hostname as `PUBLIC_URL`. |
| `GOOGLE_ALLOWED_DOMAINS` | Required | Required | Comma-separated, owner-approved campus domains. Default local list is not a production policy. |
| `GOOGLE_ALLOWED_DOMAIN` | Optional | Optional | Display/legacy single-domain hint. |
| `GOOGLE_ALLOW_ANY_DOMAIN` | Must be false | Must be false | Production boot fails if true. |
| `EMAIL_PROVIDER` | Recommended | Recommended | `resend` or `brevo`; defaults to `brevo` for backward compatibility. |
| `RESEND_API_KEY` | Required for claims if `EMAIL_PROVIDER=resend` | Required for claims if `EMAIL_PROVIDER=resend` | Recommended provider; no phone verification in signup. |
| `BREVO_API_KEY` | Required for claims if `EMAIL_PROVIDER=brevo` | Required for claims if `EMAIL_PROVIDER=brevo` | Legacy option for existing installs. |
| `EMAIL_FROM` | Required for claims | Required for claims | Must be at a verified provider domain. Public browse/report still works while email is absent. |
| `EMAIL_FROM_NAME` | Optional | Optional | Default `FindU`. |
| `EMAIL_DEV_MODE` | false/absent | false/absent | Production boot fails if true. |
| `SESSION_COOKIE_DOMAIN` | Optional | Optional | Only set for an intentional parent HTTPS domain. |
| `MOCK_SSO` | false/absent | false/absent | Deployed instances reject mock sign-in regardless of this value. |
| `RETENTION_ENABLED` | false/absent | false/absent | Retention stays inert until policy confirmation. |
| `RETENTION_POLICY_CONFIRMED` | false/absent | false/absent | Must be `true` together with `RETENTION_ENABLED=true` in production. |
| `HOLDING_DAYS` | Optional | Optional | Default 30; **[CONFIRM]** whether the clock starts at event date or report date. |
| `VERCEL_ENV`, `VERCEL` | Set by Vercel | Set by Vercel | Used to force production guards. |

`JWT_SECRET`, `CRON_SECRET`, database URLs and Blob tokens are secrets. Never place them in source, logs or client responses.

## 5. Apply migrations before deploying code

Migrations are explicit; a serverless function never mutates the schema at boot.

```bash
# Local source gate (no credentials, no real data touched)
npm run verify:data

# Preview
DATABASE_URL='postgresql://…/findu_preview' npm run migrate
DATABASE_URL='postgresql://…/findu_preview' npm run verify:data

# Production (only after owner approval)
DATABASE_URL='postgresql://…/findu_prod' npm run migrate
DATABASE_URL='postgresql://…/findu_prod' npm run verify:data
```

`verify:data` is read-only. With `DATABASE_URL`, it checks that managed database and fails if it contains demo items, live items whose titles look like smoke/fixture/test/demo rows, or local demo identities. Without `DATABASE_URL`, it applies the committed migrations to an isolated in-memory PGlite database, skips all seeding, and reports `managedDataChecked: false`; that local result does **not** verify a deployed database. The current public-facing `Final smoke link item` is row 27 in the **local SQLite file** (`is_demo = 0`, created 2026-11-29 01:48:49); it is not in source, not in migrations, and must not be imported into a managed database. Production starts from an empty schema with no seeded reports.

If legacy SQLite photos must be imported into a managed database, copy the files into `uploads/` locally and run `npm run migrate:uploads` against that target with `STORAGE_DRIVER=blob` and the target's Blob token. It only fills `photo_url` for rows that still have `photo_path`; it does not delete records or files. Do not run it against production unless the import is explicitly approved.

## 6. Deploy configuration

`vercel.json` uses:

- `buildCommand: npm run build` — regenerates the self-contained `public/index.html` and CSP hashes.
- `outputDirectory: public` — Vercel serves HTML/CSS/JS directly.
- `/api/(.*) → /api/index.js` — Express handles only API requests.
- `/guest/<43-char-token> → /index.html` — private links load as SPA routes with `no-store` and `noindex`.
- `{ "handle": "filesystem" }` **before** the SPA fallback, so real static files win.
- `no-store` headers for the app shell, CSS/JS and guest routes.
- Vercel Cron: `GET /api/cron/retention` daily at 03:00 UTC.

Do not add Express `static` middleware or `/uploads` serving to the Vercel path. The function reads `public/index.html` only to compute per-script SHA-256 CSP hashes at boot, so rebuild/redeploy after changing `public/app.js` or `public/style.css`.

Deploy only when explicitly authorized:

```bash
vercel                    # preview
vercel --prod             # production, only with approval
```

When importing from GitHub, select **`feat/findu-vercel-prep`**, not `main`. `main` does not contain `api/index.js` or `vercel.json`; a Preview built from `main` will serve the static shell but every `/api/*` request will return Vercel `404 NOT_FOUND`.

## 7. Retention job

`GET /api/cron/retention` (or POST) requires `Authorization: Bearer $CRON_SECRET`. It:

- returns `{ archived: 0, enabled: false }` while retention is disabled;
- archives only Found items older than `HOLDING_DAYS` when both retention flags are confirmed;
- is idempotent — a second run archives zero rows;
- writes no audit noise for a no-op;
- has no long-running timer and does not run at startup.

Tests never archive or delete records; they assert the disabled result and the auth boundary.

## 8. Staging verification

Use a disposable preview deployment with its own database and Blob store. The verifier creates temporary staging identities directly in that database and mints `google`-method bearer tokens. It never enables mock sign-in.

```bash
VERIFY_URL=https://findu-preview.vercel.app \
DATABASE_URL='postgresql://…/findu_preview' \
JWT_SECRET='<same secret as the preview deployment>' \
VERIFY_BYPASS_SECRET='<Preview Vercel Authentication bypass token>' \
npm run verify:staging

# Local disposable simulation (PGlite + in-memory object storage)
VERIFY_MODE=local VERIFY_URL=http://127.0.0.1:3102 npm run verify:staging
```

`VERIFY_BYPASS_SECRET` is only a local input to the verifier. It is sent as the `x-vercel-protection-bypass` request header so a protected Preview URL can be checked without making the deployment public. Do not put it in source, GitHub, Vercel env vars, or chat.

It checks, in order:

1. guest report with image;
2. public search finds the report;
3. image URL is readable on repeated no-cache reads (cold-instance simulation);
4. staff found report;
5. guest claim + emailed-link confirmation;
6. staff approval and recorded handover;
7. verified return published without answer/claimant fields;
8. guest/student/staff role denials and admin boundary;
9. logout immediately revokes the staff session.

A local disposable simulation using PGlite + in-memory object storage was run against `127.0.0.1:3102` and passed **9/9** checks. A real Vercel staging run has **not** been performed because no preview URL, managed database credentials or Blob token were provided. Before calling the deployment verified, run the command above against the preview environment and confirm the image is still readable after forcing a new function instance (for example by deploying a no-op revision between reads).

## 9. Costs and setup still required

No exact prices are claimed here because provider pricing changes. Budget for:

- **Vercel** Functions bandwidth/invocations and the plan needed for Cron (Hobby may be sufficient for preview; production should use the appropriate paid tier).
- **Managed PostgreSQL** compute, storage, connections and backups/PITR (Neon/Vercel Postgres or equivalent).
- **Vercel Blob** stored GB and egress.
- **Brevo** email volume and sender verification.
- **Domain/DNS/TLS** for the stable HTTPS hostname.
- Durable/rate-limit storage if per-instance in-memory limits are not sufficient.
- Backup/restore drills, retention-policy sign-off, and a formal security review.

## 10. Production-readiness blockers

Keep the app in preview until all of these are confirmed by the owner:

1. Guest email delivery works with real Brevo credentials and verified sender.
2. Stable HTTPS domain, Google callback URI and test users are configured.
3. Owner-confirmed desk location, hours, contact method, holding period and retention/deletion rules.
4. Allowed Google domains and staff identity/approval process are documented.
5. Managed database backups/PITR and restore procedure are tested.
6. Separate preview/production secrets, data and Blob stores are enforced.
7. Durable rate limiting and a formal security review are completed.
8. Real Vercel staging verification (section 8) passes.

## 11. GitHub CI/CD for Preview updates

`.github/workflows/ci.yml` runs on every push to `feat/findu-vercel-prep` and on pull requests into `main`. It performs `npm ci`, a high-severity dependency audit, `npm test`, a generated-frontend freshness check, and the clean local data gate. It does **not** deploy and stores **no secrets**.

Automatic Preview deploys are handled by Vercel Git integration:

1. In Vercel Project Settings → Git, connect `kulraj025/findu`.
2. Keep `main` as the Production Branch, but do not push/deploy `main` until explicitly approved.
3. Enable Preview deployments for `feat/findu-vercel-prep`.
4. Keep Vercel Authentication on Preview deployments.
5. Do not add Vercel tokens or env secrets to GitHub Actions.

After each push to the feature branch, GitHub Actions verifies source; Vercel builds a new private Preview from that same commit. Production is never promoted by this workflow.

No real records were changed or deleted.
