# Security

When an accounts server is configured, Ekigo asks everyone to sign in or create an account (with email and a
password, or with Google or Apple). Without a server, nothing leaves the device. The app talks only to your own
accounts server (`server/`), plus Google or Apple during their sign-in. This document describes how that server and the app protect accounts,
and what they don't protect against.

**Reporting a vulnerability:** email the contact address in the app's Privacy Policy. Please don't open a public issue.

## What is protected, and how

### Passwords
- Hashed with **Argon2id** (19 MiB memory, 2 iterations, OWASP's recommended settings), each with its own random salt.
  The hash is then **encrypted** as well, so a stolen database alone can't even be attacked offline.
- **Password rules**: at least one lowercase letter, one uppercase letter, one number and one special character. Nothing
  else is required. They're checked in the app (live checklist) and again on the server with the same rules file
  (`www/js/rules.js`). The strength bar is a guide only and never blocks a password: it shows Weak until all four are met, then Medium, then Good for a longer or harder-to-guess password ([zxcvbn](https://github.com/zxcvbn-ts/zxcvbn)).
  Passwords can be up to 128 characters (spaces and passphrases welcome).
- **Optional:** set `PWNED_CHECK=on` to refuse new passwords found in **known data breaches**, using Have I Been Pwned's
  k-anonymity range API: only the first 5 hex characters of the password's SHA-1 are sent, with response padding.
  It's off by default, because it refuses common passwords such as `Password1!` that meet the four rules.
- Passwords are never logged, stored in the app, or sent anywhere except over HTTPS to the server.
- Changing or resetting a password **signs out every other device** and emails a notice.

### Email addresses and usernames
- Encrypted with **AES-256-GCM** (a fresh random nonce per value). Each value is bound to its table, column and row,
  so encrypted values can't be swapped between accounts.
- Looked up through **HMAC-SHA-256 blind indexes** using a separate key, so the database never holds them in readable form.
- Encryption keys live in environment secrets, never in the database or the repository, and can be rotated.
- Usernames: 3–20 characters, letters, numbers, `_` and `.` only, **no spaces**, no look-alike Unicode, reserved names
  (admin, support…) blocked, unique regardless of case.
- Usernames containing slurs, hate terms or sexual or abusive words are refused, including spaced-out, camelCase and
  number-for-letter spellings (the list is in `www/js/rules.js`, ROT13-encoded). Short words that hide inside ordinary
  words and Japanese names (Matsushita, Fukuoka) are only blocked on their own. No word filter is complete, so a
  reporting route and the ability to rename accounts are still needed once other learners can see usernames.

### Sign in with Google and Apple
- The app only receives a signed **ID token** from Google or Apple; their passwords never pass through Ekigo.
- The server verifies every token itself: RS256 signature against the provider's published keys, issuer, audience
  (only your own client IDs), expiry, a maximum age of 10 minutes, a verified email address, and a **single-use nonce**
  issued by the server, so a token can't be replayed or taken from another site's sign-in.
- The provider's account ID is stored only as an HMAC blind index; the email is encrypted like any other.
- **No silent linking:** if the email already belongs to an Ekigo account, the sign-in is refused and the person is
  asked to log in the way they did before. This prevents takeover through a provider account that uses someone
  else's email address.
- Accounts without a password must sign in with their provider again before changing their email, adding a password
  or deleting the account. On deletion, Apple tokens are revoked as Apple requires.

### Signing in
- **No account enumeration:** sign-up and password-reset always give the same response; login errors don't say whether
  the email or the password was wrong, and a dummy hash check keeps response times the same.
- **Username availability:** while someone types a username, the app asks the server whether it's free and shows
  "available" or "taken" with a suggestion. Usernames aren't secret, but the check is limited to 120 per IP per 15 minutes
  so it can't be used to list them, and it never reveals anything about email addresses.
- **Brute-force limits:** per IP, per account and per IP+account. After 5 wrong passwords an account is locked for
  that IP for 15 minutes; after 30 in an hour it is locked for everyone. Rate-limit records are stored only as keyed hashes
  and deleted within 24 hours.
- **Email verification** before an account exists, with **6-digit codes** that expire in 15 minutes, allow 5 tries and
  are stored only as keyed hashes.
- **Sessions** are random 256-bit tokens. The server keeps only their SHA-256 hash. They expire after 30 days unused and
  180 days at most, and can be revoked (log out, log out everywhere, password change, account deletion).
- Email notices for password changes, email changes (to both addresses) and account deletion.

### Transport and the API
- HTTPS only in production (HSTS; plain HTTP is refused). Strict JSON with size limits; strict CORS allow-list;
  `Content-Security-Policy: default-src 'none'`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and
  `Cache-Control: no-store` on every response. No cookies, so no CSRF.
- The app has its own Content-Security-Policy (no inline or remote scripts) and escapes everything it displays.

### Your data
- Progress is encrypted on the server like the other fields. The app merges progress from different devices so nothing
  is lost, and device-only details (reminder time, theme, consent) never leave the device.
- **Export** everything held (in the app: Account → Download a copy of my data) and **delete** the account
  (in the app, or on `delete-account.html`), which erases it immediately.

## Limits: what this does not protect against

No system can be made impossible to breach. In particular:

- **A compromised server.** Someone who controls the running server (and so its keys in memory) can read accounts.
  Keep the host account protected with a strong password and two-factor authentication.
- **A compromised phone or browser**, malware, or someone who knows the user's password or controls their email inbox
  (email is the recovery method).
- **Weak passwords reused elsewhere.** The password rules (and the optional breach check) reduce this but can't prevent it. With only four character rules, a short password like `Aa1!` is allowed, so Argon2id, encryption at rest and rate limiting do more of the work.
- **No two-factor authentication (2FA) yet** for Ekigo accounts. See below.
- On the phone, the sign-in token is kept in the app's private storage (Android backups are disabled for the app). It is
  not yet in the Keychain/Keystore.
- **Not independently audited.** The code has an automated security test suite (`cd server && npm test`), but no
  external penetration test has been done.

## Recommended before a large public launch

1. An independent security review or penetration test of `server/` and the app.
2. Optional TOTP two-factor authentication (authenticator apps) and/or passkeys.
3. Store the sign-in token in the iOS Keychain / Android Keystore via a secure-storage plugin.
4. Turn on 2FA for every account that can reach production: hosting, DNS, email provider, GitHub, app stores.
5. Automated dependency updates (Dependabot) and regular `npm audit`.
6. Encrypted, tested backups, with the keys stored separately.
