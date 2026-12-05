/*
 * Checks a password against the Have I Been Pwned breach corpus using k-anonymity:
 * only the first 5 characters of the password's SHA-1 hash are sent, never the password.
 * If the service can't be reached, the check is skipped rather than blocking sign-ups.
 */
'use strict';
const crypto = require('node:crypto');

function createPwnedCheck({ enabled, fetchImpl = globalThis.fetch, timeoutMs = 2500 }) {
  return async function timesBreached(password) {
    if (!enabled) return 0;
    const sha1 = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    try {
      const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'ekigo-server' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return 0;
      const body = await res.text();
      for (const line of body.split('\n')) {
        const [hash, count] = line.trim().split(':');
        if (hash === suffix) return Number(count) || 0;
      }
      return 0;
    } catch (e) {
      return 0;
    }
  };
}

module.exports = { createPwnedCheck };
