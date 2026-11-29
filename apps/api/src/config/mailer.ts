import nodemailer, { type Transporter } from 'nodemailer';
import { env } from './env.js';
import { logger } from './logger.js';

let transporter: Transporter | null = null;

export function getMailer(): Transporter | null {
  if (transporter) return transporter;

  if (!env.SMTP_HOST || env.NODE_ENV === 'test') {
    return null;
  }

  try {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth:
        env.SMTP_USER && env.SMTP_PASS
          ? {
              user: env.SMTP_USER,
              pass: env.SMTP_PASS,
            }
          : undefined,
    });
    return transporter;
  } catch (err) {
    logger.error({ err, msg: 'Failed to initialize SMTP transporter' });
    return null;
  }
}

export async function sendEmailAlert(
  subject: string,
  html: string,
  recipient?: string
): Promise<boolean> {
  const mail = getMailer();
  const to = recipient || env.SMTP_FROM || 'admin@cabledesk.com';
  const from = env.SMTP_FROM || 'no-reply@cabledesk.com';

  if (!mail) {
    logger.info({
      msg: 'SMTP not configured or in test mode; email alert logged to console',
      to,
      subject,
    });
    return true;
  }

  try {
    await mail.sendMail({
      from,
      to,
      subject: `[${env.APP_NAME}] ${subject}`,
      html,
    });
    logger.info({ msg: 'Email alert sent successfully', to, subject });
    return true;
  } catch (err) {
    logger.error({ err, msg: 'Failed to send email alert', to, subject });
    return false;
  }
}

