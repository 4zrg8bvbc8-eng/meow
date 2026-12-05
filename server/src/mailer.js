/* Sends account emails. SMTP in production; printed to the console in development; captured in tests. */
'use strict';

function createMailer(config, override) {
  if (override) return override;
  if (config.mail.mode === 'smtp') {
    const nodemailer = require('nodemailer');
    // Use an smtps:// URL (TLS from the start), or smtp://…:587 with ?requireTLS=true to insist on STARTTLS.
    const transport = nodemailer.createTransport(config.mail.url);
    return { send: (msg) => transport.sendMail({ from: config.mail.from, ...msg }) };
  }
  return {
    // Development only: shows the message so codes can be typed in. Never enabled in production.
    send: async (msg) => { console.log(`\n[dev mail] to ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`); },
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function layout(app, title, lines, code) {
  const text = [title, '', ...lines, ...(code ? ['', `Your code: ${code}`, ''] : []), '', `— ${app}`,
    'You received this because this address is linked to an account. We will never ask for your password by email.'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2ee;font-family:system-ui,sans-serif;color:#1d2340">
<div style="max-width:480px;margin:0 auto;padding:28px 22px"><div style="font-weight:900;font-size:20px;color:#141c3f">${esc(app)}</div>
<div style="background:#fff;border-radius:16px;padding:22px;margin-top:14px"><h1 style="font-size:19px;margin:0 0 12px">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.5">${esc(l)}</p>`).join('')}
${code ? `<div style="font:800 32px/1 ui-monospace,monospace;letter-spacing:8px;text-align:center;background:#f4f2ee;border-radius:12px;padding:18px;margin:16px 0">${esc(code)}</div>` : ''}
</div><p style="font-size:12px;color:#6b6f85;line-height:1.5">You received this because this address is linked to an ${esc(app)} account. We will never ask for your password by email.</p></div></body></html>`;
  return { text, html };
}

/** Message templates. Codes expire after 15 minutes. */
function templates(app) {
  return {
    signupCode: (code) => ({ subject: `${code} is your ${app} verification code`, ...layout(app, 'Confirm your email', ['Enter this code in the app to finish creating your account. It expires in 15 minutes.', 'If you didn\'t try to sign up, you can ignore this email.'], code) }),
    signupExists: () => ({ subject: `Someone tried to sign up to ${app} with your email`, ...layout(app, 'You already have an account', ['Someone, hopefully you, tried to create a new account with this email address, but it already has one.', 'If it was you, log in instead, or use "Forgot password" to reset your password. If it wasn\'t you, you don\'t need to do anything: your account is safe.']) }),
    resetCode: (code) => ({ subject: `${code} is your ${app} password reset code`, ...layout(app, 'Reset your password', ['Enter this code in the app to choose a new password. It expires in 15 minutes.', 'If you didn\'t ask to reset your password, ignore this email: your password hasn\'t changed.'], code) }),
    passwordChanged: () => ({ subject: `Your ${app} password was changed`, ...layout(app, 'Your password was changed', ['The password for your account was just changed and other devices were signed out.', 'If this wasn\'t you, reset your password straight away using "Forgot password", and contact support.']) }),
    emailChangeCode: (code) => ({ subject: `${code} is your ${app} email confirmation code`, ...layout(app, 'Confirm your new email', ['Enter this code in the app to move your account to this email address. It expires in 15 minutes.', 'If you didn\'t ask for this, ignore this email.'], code) }),
    emailChangeRequested: () => ({ subject: `A change of email was requested on ${app}`, ...layout(app, 'Email change requested', ['Someone signed in to your account asked to change its email address. Nothing changes until the new address is confirmed.', 'If this wasn\'t you, change your password now.']) }),
    emailChanged: () => ({ subject: `Your ${app} email address was changed`, ...layout(app, 'Your email address was changed', ['Your account no longer uses this email address.', 'If this wasn\'t you, contact support straight away.']) }),
    emailInUse: () => ({ subject: `Someone tried to move an ${app} account to your email`, ...layout(app, 'This address already has an account', ['Someone tried to change another account\'s email to this address, but it already belongs to an account. Nothing was changed.']) }),
    accountDeleted: () => ({ subject: `Your ${app} account was deleted`, ...layout(app, 'Your account was deleted', ['Your account and its saved progress have been permanently deleted. Progress on your devices is unaffected.', 'If this wasn\'t you, contact support straight away.']) }),
  };
}

module.exports = { createMailer, templates };
