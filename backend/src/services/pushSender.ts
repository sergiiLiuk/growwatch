import webpush from 'web-push';
import { PushSubscription } from '../models';

let configured = false;

export function configurePush(): boolean {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? 'mailto:admin@growwatch.app';
    if (!publicKey || !privateKey) {
        console.warn('⚠️  VAPID keys missing — push notifications disabled');
        return false;
    }
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configured = true;
    return true;
}

export function isPushConfigured(): boolean {
    return configured;
}

export interface PushPayload {
    title: string;
    body: string;
    icon?: string;
    badge?: string;
    tag?: string;        // Browser collapses notifications sharing the same tag
    url?: string;        // Path to open on notification click
    data?: Record<string, unknown>;
}

/**
 * Wraps a flat PushPayload into the envelope Angular's ngsw-worker.js expects.
 * ngsw inspects the `notification` field and calls showNotification with it.
 * Click routing uses the `data.onActionClick.default` block.
 */
function toNgswEnvelope(payload: PushPayload): Record<string, unknown> {
    return {
        notification: {
            title: payload.title,
            body: payload.body,
            // No default `icon`: Android draws it as a second app logo on the right of the
            // notification, next to the app icon it already shows on the left.
            ...(payload.icon ? { icon: payload.icon } : {}),
            badge: payload.badge ?? '/icons/icon-72x72.png',
            tag: payload.tag,
            data: {
                ...(payload.data ?? {}),
                onActionClick: payload.url ? {
                    default: { operation: 'openWindow', url: payload.url },
                } : undefined,
            },
        },
    };
}

/**
 * High urgency so Android delivers it promptly even when the phone is idle (Doze); TTL so a
 * reminder the phone could not receive (switched off, no signal) is dropped after 6 hours
 * and does not pop up a day late.
 */
const PUSH_OPTIONS = { urgency: "high" as const, TTL: 6 * 60 * 60 };

/** What happened to one push: delivered to the push service, dropped as gone, or failed. */
export interface PushResult {
    sent: number;
    pruned: number;
    failed: number;
    /** Subscriptions the user had when sending (0 = no device to send to). */
    subscriptions: number;
}

/**
 * Sends a push to every subscription a user has. Subscriptions that fail with
 * 404 or 410 (Gone) are removed since the browser has unsubscribed.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushResult> {
    if (!configured) return { sent: 0, pruned: 0, failed: 0, subscriptions: 0 };

    const subs = await PushSubscription.find({ userId }).lean();
    if (subs.length === 0) return { sent: 0, pruned: 0, failed: 0, subscriptions: 0 };

    const json = JSON.stringify(toNgswEnvelope(payload));
    let sent = 0;
    let pruned = 0;
    let failed = 0;

    await Promise.all(subs.map(async (s) => {
        try {
            await webpush.sendNotification(
                { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                json,
                PUSH_OPTIONS,
            );
            sent++;
        } catch (err: any) {
            const status = err?.statusCode;
            if (status === 404 || status === 410) {
                await PushSubscription.deleteOne({ _id: (s as any)._id });
                pruned++;
            } else {
                failed++;
                console.error('Push send failed:', status, err?.message);
            }
        }
    }));

    return { sent, pruned, failed, subscriptions: subs.length };
}
