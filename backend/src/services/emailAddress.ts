/**
 * An address the email provider will accept: plain ASCII, no leading, trailing or
 * doubled dots before the @, and a domain of dot-separated labels ending in at
 * least two letters (or a punycode ending). Rejecting these at sign-up beats an
 * account that silently never gets its confirmation email.
 */
const LOCAL = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*";
const LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
const TLD = '(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})';
const ADDRESS = new RegExp(`^${LOCAL}@(?:${LABEL}\\.)+${TLD}$`);

export function isDeliverableEmail(email: string): boolean {
    return email.length <= 254 && email.indexOf('@') <= 64 && ADDRESS.test(email);
}

/** "grower@example.dk" -> "g***@example.dk", for logs. */
export function maskEmail(email: string): string {
    const at = email.lastIndexOf('@');
    return at > 0 ? `${email[0]}***${email.slice(at)}` : '***';
}
