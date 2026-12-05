/* SQLite storage (Node's built-in driver). Personal data is stored only in encrypted form; see crypto.js. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email_index TEXT NOT NULL UNIQUE,
  email_enc TEXT NOT NULL,
  username_index TEXT NOT NULL UNIQUE,
  username_enc TEXT NOT NULL,
  password_enc TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  password_changed_at INTEGER NOT NULL,
  pending_email_index TEXT,
  pending_email_enc TEXT,
  pending_email_code TEXT,
  pending_email_expires INTEGER,
  pending_email_attempts INTEGER NOT NULL DEFAULT 0,
  reset_code TEXT,
  reset_expires INTEGER,
  reset_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pending_signups (
  email_index TEXT PRIMARY KEY,
  email_enc TEXT NOT NULL,
  username_index TEXT NOT NULL,
  username_enc TEXT NOT NULL,
  password_enc TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pending_signups_username ON pending_signups(username_index);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_enc TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  data_enc TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Google / Apple sign-ins linked to an account. The provider's user ID is stored only as a keyed hash.
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject_index TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  refresh_enc TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject_index)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id);
-- Single-use nonces for Google / Apple sign-in, stored as hashes.
CREATE TABLE IF NOT EXISTS oauth_nonces (
  nonce_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL,
  window_ms INTEGER NOT NULL
);
`;

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  if (file !== ':memory:') try { fs.chmodSync(file, 0o600); } catch (e) { /* not supported on this filesystem */ }

  const q = (sql) => db.prepare(sql);
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return { db, q, tx, close: () => db.close() };
}

module.exports = { openDb };
