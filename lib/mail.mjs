// Outgoing email for ILA account mail (verification, trial reminders). Two transports:
//   MAIL_TRANSPORT=resend  + RESEND_API_KEY + MAIL_FROM  -> real delivery through the Resend HTTP API (verified sender domain)
//   MAIL_TRANSPORT=outbox                                -> local/test only: appends to DATA_DIR/outbox.jsonl, refused on https
// With neither, ready() is false and public self-signup stays closed (the landing page falls back to the contact form).
import fs from 'node:fs';
import path from 'node:path';

export function mailMode(env, publicUrl) {
  const t = env.MAIL_TRANSPORT || '';
  if (t === 'resend' && env.RESEND_API_KEY && env.MAIL_FROM) return 'resend';
  if (t === 'outbox' && !String(publicUrl).startsWith('https')) return 'outbox';
  return null;
}

export function makeMailer({ env, publicUrl, dataDir }) {
  const mode = mailMode(env, publicUrl);
  return {
    mode,
    ready: () => !!mode,
    async send({ to, subject, text }) {
      if (mode === 'outbox') {
        fs.appendFileSync(path.join(dataDir, 'outbox.jsonl'), JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + '\n');
        return true;
      }
      if (mode === 'resend') {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
        }).catch(() => null);
        if (!r?.ok) { console.error('mail send failed', r?.status); return false; } // never log the body: it holds the token
        return true;
      }
      return false;
    },
  };
}
