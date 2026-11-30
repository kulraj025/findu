// Async PostgreSQL data layer. Vercel Functions use a pooled managed database;
// isolated tests/local demos use an in-process PGlite Postgres instance.
// No runtime schema creation or seeding happens against a managed database.
const { AsyncLocalStorage } = require('node:async_hooks');
const { PGlite } = require('@electric-sql/pglite');
const { applyMigrations } = require('./migrate');
const { seedDemo } = require('./seed');

const txStore = new AsyncLocalStorage();
// DB_PATH is retained as a local/dev switch only: it now selects an in-process
// PGlite database, never a SQLite file. Managed deployments use DATABASE_URL.
const forcePglite = Boolean(process.env.DB_PATH) || process.env.DB_DRIVER === 'pglite';
const onVercel = Boolean(process.env.VERCEL);
const isProd = process.env.NODE_ENV === 'production';

let client;
let driver;
let ownsClient = false;

if (forcePglite) {
  client = new PGlite();
  driver = 'pglite';
  ownsClient = true;
} else if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  client = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_POOL_MAX) || 5,
    ssl: process.env.DB_SSL === 'false' ? undefined : { rejectUnauthorized: false }
  });
  driver = 'postgres';
  ownsClient = true;
} else {
  throw new Error(
    'DATABASE_URL is required. For local/dev set DB_PATH=:memory: to use in-process PGlite.'
  );
}

if ((isProd || onVercel) && driver !== 'postgres') {
  throw new Error('Production and Vercel deployments must use a managed PostgreSQL DATABASE_URL');
}

// Convert the small SQLite-style surface used by the routes into PostgreSQL:
// ? placeholders become $1..$n, and datetime('now', ?) becomes an interval.
function toPostgres(sql) {
  const text = String(sql);
  let out = '';
  let quote = null;
  let index = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      out += ch;
      // PostgreSQL standard_conforming_strings keeps backslashes literal.
      // Only a doubled quote escapes a quote; this keeps ESCAPE '\' intact.
      if (ch === quote) {
        if (text[i + 1] === quote) { out += quote; i += 1; } else quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    if (ch === '?') {
      index += 1;
      if (/\bdatetime\('now'\s*,\s*$/i.test(out)) {
        out = out.replace(/\bdatetime\('now'\s*,\s*$/i, '');
        out += `(now() + ($${index})::interval)`;
      } else {
        out += `$${index}`;
      }
      continue;
    }
    out += ch;
  }

  return out.replace(/\bdatetime\('now'\)/gi, 'now()');
}

async function queryOn(target, sql, params = []) {
  const pgSql = toPostgres(sql);
  return target.query(pgSql, params);
}

function makeAdapter(waitFor) {
  async function active() {
    await waitFor();
    return txStore.getStore() || client;
  }

  async function get(sql, ...params) {
    const result = await queryOn(await active(), sql, params);
    return result.rows[0];
  }

  async function all(sql, ...params) {
    const result = await queryOn(await active(), sql, params);
    return result.rows;
  }

  async function run(sql, ...params) {
    const target = await active();
    const pgSql = toPostgres(sql);
    const table = (/^\s*INSERT\s+INTO\s+([a-z_]+)/i.exec(pgSql) || [])[1] || '';
    const idTables = new Set(['users', 'items', 'guest_access', 'claims', 'handovers', 'notifications', 'audit_log']);
    const wantsId = idTables.has(table.toLowerCase());
    const finalSql = wantsId && !/\bRETURNING\b/i.test(pgSql) ? `${pgSql} RETURNING id` : pgSql;
    const result = await target.query(finalSql, params);
    return {
      changes: result.rowCount ?? result.affectedRows ?? 0,
      lastInsertRowid: result.rows && result.rows[0] ? result.rows[0].id : undefined,
      rows: result.rows || []
    };
  }

  async function exec(sql) {
    const target = await active();
    if (typeof target.exec === 'function') await target.exec(sql);
    else await target.query(sql);
  }

  async function transaction(fn) {
    const target = await active();
    const nested = Boolean(txStore.getStore());
    if (nested) return fn();
    let connection = target;
    let release = null;
    if (typeof target.connect === 'function') {
      connection = await target.connect();
      release = () => connection.release();
    }
    try {
      await connection.query('BEGIN');
      const result = await txStore.run(connection, () => fn());
      await connection.query('COMMIT');
      return result;
    } catch (err) {
      try { await connection.query('ROLLBACK'); } catch { /* connection may already be gone */ }
      throw err;
    } finally {
      if (release) release();
    }
  }

  function prepare(sql) {
    return {
      get: (...params) => get(sql, ...params),
      all: (...params) => all(sql, ...params),
      run: (...params) => run(sql, ...params)
    };
  }

  return { get, all, run, exec, transaction, prepare };
}

// Bootstrap only the in-process test/dev database. Managed databases are migrated
// explicitly by `npm run migrate` so deployments never mutate a schema implicitly.
const bootstrap = makeAdapter(async () => {});
const ready = driver === 'pglite'
  ? (async () => {
      await applyMigrations(bootstrap);
      // Local demo identities are normally ensured here. Data-verification runs
      // set SKIP_SEED=true so they inspect a clean migrated schema only.
      if (process.env.SKIP_SEED !== 'true') await seedDemo(bootstrap);
    })()
  : Promise.resolve();

const db = makeAdapter(() => ready);

async function close() {
  await ready.catch(() => {});
  if (ownsClient && client) {
    if (typeof client.close === 'function') await client.close();
    if (typeof client.end === 'function') await client.end();
  }
}

module.exports = db;
module.exports.driver = driver;
module.exports.ready = ready;
module.exports.close = close;
module.exports.toPostgres = toPostgres;
