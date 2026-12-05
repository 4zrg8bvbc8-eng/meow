# Ekigo accounts server

A small Node.js API that gives Ekigo optional accounts: sign-up with email verification, login by email or
username, password reset, account management, data export, account deletion and encrypted progress sync.
The app works without it; accounts switch on when you set `apiBase` in `www/js/config.js`.

How it protects emails and passwords is described in [SECURITY.md](../SECURITY.md).

The account screens are hidden in the app until `apiBase` is set. [This screenshot](../docs/account-screens.png) shows them
running against a local server.

- **Runtime:** Node.js 24 or newer, using the built-in SQLite (`node:sqlite`). There is no separate database server.
- **Dependencies:** `argon2` (password hashing), `nodemailer` (email), `@zxcvbn-ts/*` (password strength). That's all.
- **Tests:** `npm test` runs 26 security tests: encryption at rest, no account enumeration, brute-force limits,
  code expiry, session revocation, CORS, HTTPS and more.

## Run it on your computer

```sh
cd server
npm install
npm start          # http://127.0.0.1:8787, temporary keys, emails printed to this terminal
```

Then set `apiBase: 'http://127.0.0.1:8787'` in `www/js/config.js`, run `npm run serve` in the project root and
open http://127.0.0.1:8080. Verification codes appear in the server's terminal. Put `apiBase` back to your
real HTTPS address before you build the phone apps.

## Put it online

You need three things: a host that runs a Docker container with a persistent disk, an email-sending service,
and a domain name (for example `api.yourdomain.com`).

1. **Generate keys** (once): `npm run keys`. Copy the three lines into your host's *secrets* settings.
   Also store them offline (for example in a password manager). If you lose `EKIGO_DATA_KEY`, every account is lost.
2. **Email:** create an account with a transactional email provider (Postmark, Amazon SES, Mailgun, Brevo,
   Resend…), verify your domain, and add the SPF, DKIM and DMARC DNS records it gives you, so codes don't land in
   spam. Set `SMTP_URL` and `MAIL_FROM`.
3. **Deploy** the `server/` folder with the included `Dockerfile`. Any of these work:
   - **Fly.io:** `fly launch` in `server/`, then `fly volumes create data --size 1`, mount it at `/data`, and
     `fly secrets set EKIGO_DATA_KEY=… EKIGO_INDEX_KEY=… SMTP_URL=… MAIL_FROM=…`.
   - **Render / Railway:** new web service from this repository, root directory `server`, add a persistent disk
     mounted at `/data`, and add the variables from `.env.example`.
   - **Your own VPS:** `docker build -t ekigo-api . && docker run -d -v ekigo-data:/data --env-file .env -p 127.0.0.1:8787:8787 ekigo-api`,
     with Caddy or nginx in front for HTTPS.
4. Set `TRUST_PROXY=true` when the host puts an HTTPS proxy in front (all of the above do), and set
   `CORS_ORIGINS` to `capacitor://localhost,https://localhost` plus the address of your website if you host the
   web version or `delete-account.html`.
5. Check `https://api.yourdomain.com/health` returns `{"ok":true}`.
6. In the app, set `apiBase: 'https://api.yourdomain.com'`, plus `hostingProvider` and `emailProvider` (they are
   named in the Privacy Policy). Rebuild the apps.

Every setting is explained in [`.env.example`](.env.example). In production the server refuses to start without
encryption keys and email settings, and refuses plain-HTTP requests.

## Running it safely

- **Backups:** back up `/data/ekigo.db` daily (for example with your host's volume snapshots). Store backups
  away from the keys. Personal fields in the file are encrypted, so a stolen backup without the keys exposes
  no emails, usernames, password hashes or progress.
- **Updates:** run `npm audit` and update dependencies monthly; rebuild the image to pick up Node.js security releases.
- **Key rotation:** generate a new data key, set it as `EKIGO_DATA_KEY` with `EKIGO_DATA_KEY_ID=2`, and move the
  old one to `EKIGO_OLD_DATA_KEYS=1:oldkey`. Old records stay readable and new writes use the new key.
  (The index key can't be rotated without re-indexing; keep it secret.)
- **Logs:** the server doesn't log requests, IP addresses, emails or passwords. Your host's proxy might: check its
  log retention settings.
- **Monitoring:** watch the `/health` endpoint and your email provider's bounce and complaint reports.

## API

All requests and responses are JSON. Authenticated requests send `Authorization: Bearer <token>`.

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/v1/auth/signup` | `email, username, password, acceptTerms, ageConfirmed` | 202 always (no enumeration); emails a code |
| POST | `/v1/auth/signup/resend` | `email` | |
| POST | `/v1/auth/signup/verify` | `email, code, device?` | 201 `{ token, expiresAt, user }` |
| POST | `/v1/auth/login` | `login` (email or username), `password`, `device?` | `{ token, expiresAt, user }` |
| POST | `/v1/auth/logout`, `/v1/auth/logout-all` | | auth |
| POST | `/v1/auth/password/forgot` | `email` | 202 always |
| POST | `/v1/auth/password/reset` | `email, code, password, device?` | signs out every other device |
| GET | `/v1/me` | | auth |
| POST | `/v1/me/password` | `currentPassword, newPassword` | auth; signs out other devices |
| POST | `/v1/me/username` | `username` | auth |
| POST | `/v1/me/email` → `/v1/me/email/verify` | `password, email` → `code` | auth |
| GET | `/v1/me/export` | | auth; everything held, decrypted |
| POST | `/v1/me/delete` | `password` | auth; erases account, sessions and progress |
| GET / PUT | `/v1/progress` | `rev, data` | auth; 409 with the server copy on conflict |
