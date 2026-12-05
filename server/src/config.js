/* Server settings, read from environment variables. See .env.example. */
'use strict';
const crypto = require('node:crypto');

function key(name, env, { required }) {
  const raw = env[name];
  if (!raw) {
    if (required) throw new Error(`${name} is not set. Run "npm run keys" to generate one.`);
    return null;
  }
  const buf = Buffer.from(raw, 'base64');
  if (buf.length !== 32) throw new Error(`${name} must be 32 random bytes, base64-encoded (got ${buf.length} bytes).`);
  return buf;
}

function load(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const warnings = [];

  // Encryption keys. In production they are mandatory; in development a throwaway pair is generated,
  // which means data written in one run can't be read in the next.
  let dataKey = key('EKIGO_DATA_KEY', env, { required: production });
  let indexKey = key('EKIGO_INDEX_KEY', env, { required: production });
  if (!dataKey || !indexKey) {
    warnings.push('EKIGO_DATA_KEY / EKIGO_INDEX_KEY not set: using temporary keys (development only).');
    dataKey = dataKey || crypto.randomBytes(32);
    indexKey = indexKey || crypto.randomBytes(32);
  }
  const dataKeyId = Number(env.EKIGO_DATA_KEY_ID || 1);
  // Previous data keys stay readable after a rotation: "1:base64,2:base64".
  const oldKeys = {};
  String(env.EKIGO_OLD_DATA_KEYS || '').split(',').filter(Boolean).forEach((pair) => {
    const [id, b64] = pair.split(':');
    const buf = Buffer.from(b64 || '', 'base64');
    if (!Number(id) || buf.length !== 32) throw new Error('EKIGO_OLD_DATA_KEYS must look like "1:base64key,2:base64key".');
    oldKeys[Number(id)] = buf;
  });
  if (Object.values(oldKeys).some((k) => k.equals(indexKey)) || dataKey.equals(indexKey)) throw new Error('EKIGO_INDEX_KEY must be different from the data keys.');

  const mail = {
    url: env.SMTP_URL || '',
    from: env.MAIL_FROM || 'Ekigo <no-reply@example.com>',
    mode: env.SMTP_URL ? 'smtp' : production ? 'missing' : 'console',
  };
  if (production && mail.mode === 'missing') throw new Error('SMTP_URL must be set in production so verification and reset codes can be emailed.');
  if (production && !env.MAIL_FROM) throw new Error('MAIL_FROM must be set in production, e.g. "Ekigo <no-reply@yourdomain.com>".');

  // Sign in with Google / Apple: the OAuth client IDs whose ID tokens we accept (comma-separated).
  const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const google = { clientIds: list(env.GOOGLE_CLIENT_IDS) };
  const apple = {
    clientIds: list(env.APPLE_CLIENT_IDS),
    teamId: env.APPLE_TEAM_ID || '',
    keyId: env.APPLE_KEY_ID || '',
    privateKey: String(env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  };
  if (apple.clientIds.length && !(apple.teamId && apple.keyId && apple.privateKey)) {
    const msg = 'APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY must be set with APPLE_CLIENT_IDS: Apple requires sign-in tokens to be revoked when an account is deleted.';
    if (production) throw new Error(msg);
    warnings.push(msg);
  }

  const origins = (env.CORS_ORIGINS || 'capacitor://localhost,https://localhost,http://localhost,http://localhost:8080,http://127.0.0.1:8080')
    .split(',').map((s) => s.trim()).filter(Boolean);

  return {
    production,
    warnings,
    port: Number(env.PORT || 8787),
    host: env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    databasePath: env.DATABASE_PATH || 'data/ekigo.db',
    keys: { dataKey, dataKeyId, oldKeys, indexKey },
    mail,
    origins,
    // Behind a TLS-terminating proxy (Fly.io, Render, Railway, nginx…): trust X-Forwarded-For/Proto from it.
    trustProxy: env.TRUST_PROXY === 'true',
    requireHttps: production && env.REQUIRE_HTTPS !== 'false',
    // Optional breach check for new passwords. Off unless PWNED_CHECK=on, so the only password rules are the four in rules.js.
    pwnedCheck: env.PWNED_CHECK === 'on',
    argon2: {
      memoryCost: Number(env.ARGON2_MEMORY_KIB || 19456), // OWASP: Argon2id, 19 MiB, 2 iterations, 1 lane
      timeCost: Number(env.ARGON2_ITERATIONS || 2),
      parallelism: 1,
    },
    google,
    apple,
    appName: env.APP_NAME || 'Ekigo',
    supportEmail: env.SUPPORT_EMAIL || '',
  };
}

module.exports = { load };
