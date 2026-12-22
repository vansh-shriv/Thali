import 'server-only';
import { env } from './env';

type Email = { to: string; subject: string; text: string };

/** Sends through Resend. Without a key, the email is printed in development so links can still be followed. */
export async function sendEmail({ to, subject, text }: Email) {
  const config = env.email;
  if (!config) {
    if (process.env.NODE_ENV !== 'production') console.info(`\nEmail to ${to}\n${subject}\n\n${text}\n`);
    else console.warn('An email was not sent: set RESEND_API_KEY and EMAIL_FROM.');
    return;
  }
  const response = await fetch(`${config.url}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}`);
}
