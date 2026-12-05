/*
 * "Sign in with Google" and "Sign in with Apple".
 *
 * The app gets an ID token (a signed JWT) from Google or Apple and sends it here. We check it ourselves:
 *  - signature (RS256) against the provider's published keys (JWKS, cached, refreshed for unknown key ids),
 *  - issuer, audience (one of our own client IDs), expiry and issue time,
 *  - a single-use nonce we issued, so a token can't be replayed or obtained for a different session,
 *  - a verified email address.
 * We never see the user's Google or Apple password.
 *
 * Apple also requires that, when an account is deleted, its Apple tokens are revoked. For that we exchange
 * the one-time authorization code for a refresh token at sign-up (stored encrypted) and revoke it on deletion.
 */
'use strict';
const crypto = require('node:crypto');

const PROVIDERS = {
  google: { issuers: ['https://accounts.google.com', 'accounts.google.com'], jwks: 'https://www.googleapis.com/oauth2/v3/certs' },
  apple: { issuers: ['https://appleid.apple.com'], jwks: 'https://appleid.apple.com/auth/keys' },
};
const SKEW = 60; // seconds of clock difference tolerated
const MAX_TOKEN_AGE = 10 * 60; // an ID token older than this is refused, even if it hasn't expired

class OAuthError extends Error {
  constructor(message) { super(message); this.name = 'OAuthError'; }
}

const b64uJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

function createOAuth(cfg, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const nowSec = () => Math.floor((deps.now ? deps.now() : Date.now()) / 1000);
  const audiences = { google: cfg.google.clientIds, apple: cfg.apple.clientIds };
  const enabled = (p) => !!(PROVIDERS[p] && audiences[p] && audiences[p].length);

  // ------------------------------------------------------------ provider keys
  const cache = {}; // provider -> { keys: Map(kid -> KeyObject), expires, lastFetch }
  async function fetchKeys(provider) {
    const res = await fetchImpl(PROVIDERS[provider].jwks, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new OAuthError('Could not reach ' + provider + ' to check the sign-in. Please try again.');
    const { keys = [] } = await res.json();
    const map = new Map();
    keys.filter((k) => k.kty === 'RSA' && k.kid).forEach((k) => {
      try { map.set(k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })); } catch (e) { /* skip malformed key */ }
    });
    const m = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
    const ttl = Math.min(Math.max(m ? Number(m[1]) : 3600, 300), 24 * 3600);
    cache[provider] = { keys: map, expires: nowSec() + ttl, lastFetch: nowSec() };
    return map;
  }
  async function keyFor(provider, kid) {
    let c = cache[provider];
    if (!c || c.expires < nowSec()) await fetchKeys(provider);
    c = cache[provider];
    if (!c.keys.has(kid) && nowSec() - c.lastFetch > 60) await fetchKeys(provider); // keys rotated
    const k = cache[provider].keys.get(kid);
    if (!k) throw new OAuthError('This sign-in couldn\'t be verified.');
    return k;
  }

  /** Verifies an ID token and returns its claims. Throws OAuthError with a user-facing message. */
  async function verify(provider, idToken) {
    if (!enabled(provider)) throw new OAuthError('That sign-in option isn\'t available.');
    const parts = String(idToken || '').split('.');
    if (parts.length !== 3 || idToken.length > 8192) throw new OAuthError('This sign-in couldn\'t be verified.');
    let header, claims;
    try { header = b64uJson(parts[0]); claims = b64uJson(parts[1]); } catch (e) { throw new OAuthError('This sign-in couldn\'t be verified.'); }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new OAuthError('This sign-in couldn\'t be verified.');
    const key = await keyFor(provider, header.kid);
    const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'));
    if (!ok) throw new OAuthError('This sign-in couldn\'t be verified.');

    const t = nowSec();
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!PROVIDERS[provider].issuers.includes(claims.iss)) throw new OAuthError('This sign-in couldn\'t be verified.');
    if (!aud.some((a) => audiences[provider].includes(a))) throw new OAuthError('This sign-in was meant for a different app.');
    if (typeof claims.exp !== 'number' || claims.exp + SKEW < t) throw new OAuthError('This sign-in has expired. Please try again.');
    if (typeof claims.iat !== 'number' || claims.iat - SKEW > t || t - claims.iat > MAX_TOKEN_AGE) throw new OAuthError('This sign-in has expired. Please try again.');
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new OAuthError('This sign-in couldn\'t be verified.');
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (typeof claims.email !== 'string' || !verified) throw new OAuthError(`Your ${provider === 'google' ? 'Google' : 'Apple'} account needs a verified email address.`);
    return { ...claims, audience: aud.find((a) => audiences[provider].includes(a)) };
  }

  /** The nonce in a token is either what we issued, or its SHA-256 (Apple's recommended form). */
  const nonceMatches = (claimNonce, issued) => typeof claimNonce === 'string' && typeof issued === 'string' && issued.length > 0
    && (claimNonce === issued || claimNonce === crypto.createHash('sha256').update(issued).digest('hex'));

  // ------------------------------------------------------------ Apple token exchange and revocation
  const appleReady = () => !!(cfg.apple.teamId && cfg.apple.keyId && cfg.apple.privateKey);
  function appleClientSecret(clientId) {
    const t = nowSec();
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const data = enc({ alg: 'ES256', kid: cfg.apple.keyId }) + '.' + enc({ iss: cfg.apple.teamId, iat: t, exp: t + 300, aud: 'https://appleid.apple.com', sub: clientId });
    const sig = crypto.sign('sha256', Buffer.from(data), { key: cfg.apple.privateKey, dsaEncoding: 'ieee-p1363' });
    return data + '.' + sig.toString('base64url');
  }
  async function applePost(path, clientId, fields) {
    const body = new URLSearchParams({ client_id: clientId, client_secret: appleClientSecret(clientId), ...fields });
    return fetchImpl('https://appleid.apple.com' + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  }
  /** Returns a refresh token, or null if Apple keys aren't configured or the exchange fails. */
  async function appleExchange(clientId, code) {
    if (!appleReady() || !code) return null;
    const res = await applePost('/auth/token', clientId, { code, grant_type: 'authorization_code' });
    if (!res.ok) return null;
    const j = await res.json();
    return typeof j.refresh_token === 'string' ? j.refresh_token : null;
  }
  async function appleRevoke(clientId, refreshToken) {
    if (!appleReady() || !refreshToken) return false;
    const res = await applePost('/auth/revoke', clientId, { token: refreshToken, token_type_hint: 'refresh_token' });
    return res.ok;
  }

  return { enabled, verify, nonceMatches, appleExchange, appleRevoke, appleReady };
}

module.exports = { createOAuth, OAuthError, PROVIDERS };
