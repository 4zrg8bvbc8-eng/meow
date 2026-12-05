/*
 * Field-level encryption and keyed hashing.
 *
 * - seal/open: AES-256-GCM with a fresh random 96-bit nonce per value. Each value is bound to its row and
 *   column through additional authenticated data, so ciphertexts can't be swapped between users or fields.
 *   Format: "e1.<keyId>.<nonce>.<ciphertext>.<tag>" (base64url), so keys can be rotated.
 * - index: HMAC-SHA256 "blind index" used to look up emails and usernames without storing them in clear.
 * - Tokens are random 256-bit values; only their SHA-256 hash is stored.
 */
'use strict';
const crypto = require('node:crypto');

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(s, 'base64url');

function derive(master, info) {
  return Buffer.from(crypto.hkdfSync('sha256', master, Buffer.alloc(0), Buffer.from(info), 32));
}

function createCrypto({ dataKey, dataKeyId, oldKeys = {}, indexKey }) {
  const encKeys = { [dataKeyId]: derive(dataKey, 'ekigo field encryption v1') };
  Object.entries(oldKeys).forEach(([id, k]) => { if (!encKeys[id]) encKeys[id] = derive(k, 'ekigo field encryption v1'); });
  const macKey = derive(indexKey, 'ekigo blind index v1');

  function seal(plaintext, aad) {
    if (plaintext == null) return null;
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encKeys[dataKeyId], nonce);
    cipher.setAAD(Buffer.from(String(aad)));
    const ct = Buffer.concat([cipher.update(Buffer.from(String(plaintext), 'utf8')), cipher.final()]);
    return ['e1', dataKeyId, b64u(nonce), b64u(ct), b64u(cipher.getAuthTag())].join('.');
  }

  function open(sealed, aad) {
    if (sealed == null) return null;
    const [v, kid, nonce, ct, tag] = String(sealed).split('.');
    const key = encKeys[kid];
    if (v !== 'e1' || !key) throw new Error('Unreadable encrypted value (unknown format or key).');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, fromB64u(nonce));
    decipher.setAAD(Buffer.from(String(aad)));
    decipher.setAuthTag(fromB64u(tag));
    return Buffer.concat([decipher.update(fromB64u(ct)), decipher.final()]).toString('utf8');
  }

  /** True if a value was sealed with an older key and should be re-encrypted. */
  const isStale = (sealed) => !!sealed && String(sealed).split('.')[1] !== String(dataKeyId);

  const index = (kind, value) => crypto.createHmac('sha256', macKey).update(kind).update('\0').update(String(value)).digest('hex');

  return { seal, open, isStale, index };
}

const randomId = () => crypto.randomBytes(16).toString('hex');
const newToken = () => 'ekg_' + b64u(crypto.randomBytes(32));
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

module.exports = { createCrypto, randomId, newToken, hashToken, newCode, safeEqualHex };
