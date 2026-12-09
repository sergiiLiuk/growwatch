import { Resend } from 'resend';
import { maskEmail } from './emailAddress';

import type { AppLocale } from '../locale';

export type EmailLocale = AppLocale;

let resend: Resend | null = null;

function getClient(): Resend | null {
    if (resend) return resend;
    const key = process.env.RESEND_API_KEY;
    if (!key) return null;
    resend = new Resend(key);
    return resend;
}

const FROM = process.env.FROM_EMAIL ?? 'GrowWatch <no-reply@growwatch.app>';

interface EmailCopy {
    subject: string;
    heading: string;
    body: string;
    cta: string;
    footer: string;
}

const RESET_COPY: Record<EmailLocale, EmailCopy> = {
    en: {
        subject: 'Reset your GrowWatch password',
        heading: 'Reset your password',
        body: "Someone (hopefully you) asked to reset the password for your GrowWatch account. Click the button below to choose a new one. The link works for one hour.",
        cta: 'Reset password',
        footer: "If you didn't request this, you can safely ignore this email — your password stays the same.",
    },
    da: {
        subject: 'Nulstil din GrowWatch-adgangskode',
        heading: 'Nulstil din adgangskode',
        body: 'Nogen (forhåbentlig dig) har bedt om at nulstille adgangskoden til din GrowWatch-konto. Klik på knappen nedenfor for at vælge en ny. Linket virker i én time.',
        cta: 'Nulstil adgangskode',
        footer: 'Hvis det ikke var dig, kan du ignorere denne e-mail — din adgangskode bliver ikke ændret.',
    },
    nb: {
        subject: 'Tilbakestill GrowWatch-passordet ditt',
        heading: 'Tilbakestill passordet ditt',
        body: 'Noen (forhåpentligvis deg) har bedt om å tilbakestille passordet til GrowWatch-kontoen din. Trykk på knappen nedenfor for å velge et nytt. Lenken fungerer i én time.',
        cta: 'Tilbakestill passord',
        footer: 'Hvis det ikke var deg, kan du se bort fra denne e-posten — passordet ditt blir ikke endret.',
    },
    sv: {
        subject: 'Återställ ditt GrowWatch-lösenord',
        heading: 'Återställ ditt lösenord',
        body: 'Någon (förhoppningsvis du) har bett om att återställa lösenordet till ditt GrowWatch-konto. Klicka på knappen nedan för att välja ett nytt. Länken fungerar i en timme.',
        cta: 'Återställ lösenord',
        footer: 'Om det inte var du kan du bortse från det här mejlet — ditt lösenord ändras inte.',
    },
};

const VERIFY_COPY: Record<EmailLocale, EmailCopy> = {
    en: {
        subject: 'Confirm your GrowWatch email',
        heading: 'Confirm your email',
        body: 'Welcome to GrowWatch! Tap the button below to confirm this is your email address. The link works for 24 hours.',
        cta: 'Confirm email',
        footer: "If you didn't sign up for GrowWatch, you can ignore this email.",
    },
    da: {
        subject: 'Bekræft din GrowWatch-e-mail',
        heading: 'Bekræft din e-mail',
        body: 'Velkommen til GrowWatch! Tryk på knappen nedenfor for at bekræfte, at dette er din e-mailadresse. Linket virker i 24 timer.',
        cta: 'Bekræft e-mail',
        footer: 'Hvis du ikke har oprettet en GrowWatch-konto, kan du ignorere denne e-mail.',
    },
    nb: {
        subject: 'Bekreft GrowWatch-e-posten din',
        heading: 'Bekreft e-posten din',
        body: 'Velkommen til GrowWatch! Trykk på knappen nedenfor for å bekrefte at dette er e-postadressen din. Lenken fungerer i 24 timer.',
        cta: 'Bekreft e-post',
        footer: 'Hvis du ikke har opprettet en GrowWatch-konto, kan du se bort fra denne e-posten.',
    },
    sv: {
        subject: 'Bekräfta din e-post för GrowWatch',
        heading: 'Bekräfta din e-post',
        body: 'Välkommen till GrowWatch! Tryck på knappen nedan för att bekräfta att det här är din e-postadress. Länken fungerar i 24 timmar.',
        cta: 'Bekräfta e-post',
        footer: 'Om du inte har skapat ett GrowWatch-konto kan du bortse från det här mejlet.',
    },
};

function renderHtml(c: EmailCopy, locale: EmailLocale, url: string): string {
    return `<!DOCTYPE html>
<html lang="${locale}">
<body style="margin:0;padding:0;background:#f5f1ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f1ea;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px;">
        <tr><td>
          <h1 style="margin:0 0 12px;font-size:22px;font-weight:600;color:#15803d;">GrowWatch</h1>
          <h2 style="margin:0 0 16px;font-size:18px;font-weight:500;">${c.heading}</h2>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#374151;">${c.body}</p>
          <p style="margin:0 0 24px;">
            <a href="${url}" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px;">${c.cta}</a>
          </p>
          <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#6b7280;">${c.footer}</p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#9ca3af;word-break:break-all;">${url}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function renderText(c: EmailCopy, url: string): string {
    return `${c.heading}\n\n${c.body}\n\n${c.cta}: ${url}\n\n${c.footer}`;
}

async function sendOrStub(label: string, email: string, locale: EmailLocale, url: string, c: EmailCopy): Promise<void> {
    const client = getClient();
    if (!client) {
        console.log(`────────── [STUB EMAIL] ${label} ──────────`);
        console.log(`To:      ${email}`);
        console.log(`Locale:  ${locale}`);
        console.log(`Link:    ${url}`);
        console.log('(RESEND_API_KEY not set — set it in env to send real email)');
        console.log('─────────────────────────────────────────────────');
        return;
    }
    const { data, error } = await client.emails.send({
        from: FROM,
        to: email,
        subject: c.subject,
        html: renderHtml(c, locale, url),
        text: renderText(c, url),
    });
    if (error) {
        console.error(`Resend ${label} send failed:`, error);
        throw new Error(`Failed to send ${label.toLowerCase()} email`);
    }
    console.log(`Email sent: ${label} to ${maskEmail(email)}${data?.id ? ` (${data.id})` : ''}`);
}

export async function sendPasswordResetEmail(email: string, resetUrl: string, locale: EmailLocale = 'da'): Promise<void> {
    await sendOrStub('Password reset', email, locale, resetUrl, RESET_COPY[locale]);
}

export async function sendEmailVerificationEmail(email: string, verifyUrl: string, locale: EmailLocale = 'da'): Promise<void> {
    await sendOrStub('Email verification', email, locale, verifyUrl, VERIFY_COPY[locale]);
}

// ─── Owner email per feedback report (English only, owner-facing) ──────────
export interface FeedbackEmailReport {
    id: string;
    type: 'problem' | 'idea' | 'other';
    email: string;
    message: string;
    context: Record<string, string> | null;
    createdAt: Date;
}

const FEEDBACK_TYPE_LABEL = { problem: 'Problem', idea: 'Idea', other: 'Other' } as const;

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function feedbackEmailContent(r: FeedbackEmailReport): { subject: string; text: string; html: string } {
    const label = FEEDBACK_TYPE_LABEL[r.type];
    const adminUrl = `${process.env.FRONTEND_URL || 'http://localhost:4200'}/admin#feedback`;
    const details = r.context ? Object.entries(r.context).map(([k, v]) => `${k}: ${v}`) : [];
    const subject = `[GrowWatch feedback] ${label} from ${r.email}`;
    const text = [
        `${label} from ${r.email}`,
        `Sent: ${r.createdAt.toISOString()}`,
        '',
        r.message,
        '',
        details.length ? `Technical details:\n${details.join('\n')}` : 'Technical details: not included',
        '',
        `Open in Admin: ${adminUrl}`,
    ].join('\n');
    const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#1f2937;">
  <p style="margin:0 0 8px;"><strong>${label}</strong> from <a href="mailto:${escapeHtml(r.email)}">${escapeHtml(r.email)}</a></p>
  <p style="margin:0 0 16px;color:#6b7280;font-size:13px;">Sent ${r.createdAt.toISOString()}</p>
  <p style="margin:0 0 16px;white-space:pre-wrap;">${escapeHtml(r.message)}</p>
  <p style="margin:0 0 16px;color:#374151;font-size:13px;white-space:pre-wrap;">${details.length ? escapeHtml(details.join('\n')) : 'Technical details: not included'}</p>
  <p style="margin:0;"><a href="${escapeHtml(adminUrl)}">Open in Admin</a></p>
</div>`;
    return { subject, text, html };
}

/**
 * Emails the owner (FEEDBACK_EMAIL) about a new report. 'off' when FEEDBACK_EMAIL
 * is unset, 'stub' without RESEND_API_KEY (logged only); throws on a provider error.
 */
export async function sendFeedbackEmail(r: FeedbackEmailReport): Promise<'sent' | 'stub' | 'off'> {
    const to = (process.env.FEEDBACK_EMAIL ?? '').trim();
    if (!to) return 'off';
    const c = feedbackEmailContent(r);
    const client = getClient();
    if (!client) {
        console.log(`────────── [STUB EMAIL] Feedback ──────────\nTo: ${to}\nSubject: ${c.subject}\n${c.text}\n─────────────────────────────────────────────────`);
        return 'stub';
    }
    const { data, error } = await client.emails.send({ from: FROM, to, replyTo: r.email, subject: c.subject, html: c.html, text: c.text });
    if (error) {
        console.error('Resend feedback send failed:', error);
        throw new Error('Failed to send feedback email');
    }
    console.log(`Email sent: Feedback to ${maskEmail(to)}${data?.id ? ` (${data.id})` : ''}`);
    return 'sent';
}
