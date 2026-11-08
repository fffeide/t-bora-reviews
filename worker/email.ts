export interface MailEnvironment {
  RESEND_API_KEY?: string;
  MAIL_FROM_REVIEWS?: string;
  MAIL_FROM_SECURITY?: string;
}

export type MailKind = 'reviews' | 'security';

export interface TransactionalEmail {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}

export type MailResult =
  | { ok: true; id: string }
  | { ok: false; code: 'MAIL_NOT_CONFIGURED' | 'INVALID_RECIPIENT' | 'RESEND_REJECTED' };

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function validRecipients(value: string | string[]): string[] | null {
  const recipients = (Array.isArray(value) ? value : [value])
    .map((item) => item.trim().toLowerCase());
  if (!recipients.length || recipients.length > 10) return null;
  if (recipients.some((item) => item.length > 254 || !EMAIL_PATTERN.test(item))) return null;
  return recipients;
}

/**
 * Envía correo transaccional desde una identidad separada por módulo.
 * No registra destinatarios, contenido, API keys ni respuestas de Resend.
 */
export async function sendTransactionalEmail(
  env: MailEnvironment,
  kind: MailKind,
  message: TransactionalEmail,
): Promise<MailResult> {
  const apiKey = env.RESEND_API_KEY;
  const from = kind === 'security' ? env.MAIL_FROM_SECURITY : env.MAIL_FROM_REVIEWS;
  const to = validRecipients(message.to);

  if (!apiKey || !from) return { ok: false, code: 'MAIL_NOT_CONFIGURED' };
  if (!to || !message.subject.trim() || !message.text.trim()) {
    return { ok: false, code: 'INVALID_RECIPIENT' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        subject: message.subject.slice(0, 180),
        text: message.text.slice(0, 20000),
        ...(message.html ? { html: message.html.slice(0, 40000) } : {}),
      }),
    });

    if (!response.ok) return { ok: false, code: 'RESEND_REJECTED' };
    const result = await response.json() as { id?: string };
    if (!result.id) return { ok: false, code: 'RESEND_REJECTED' };
    return { ok: true, id: result.id };
  } catch {
    return { ok: false, code: 'RESEND_REJECTED' };
  }
}

/** Las alertas de seguridad siempre llegan al buzón operativo fijo. */
export async function sendSecurityAlert(
  env: MailEnvironment,
  subject: string,
  text: string,
): Promise<MailResult> {
  return sendTransactionalEmail(env, 'security', {
    to: 'acceso@tabora.ar',
    subject: `[Tábora Seguridad] ${subject.slice(0, 140)}`,
    text: text.slice(0, 12000),
  });
}
