import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SwPush } from '@angular/service-worker';
import { ApolloClient, gql } from '@apollo/client/core';
import { GraphQLClientService } from './graphql-client.service';
import { isIos, isStandalone } from './install.service';

const VAPID_QUERY = gql`query VapidPublicKey { vapidPublicKey }`;
const SUBSCRIBE = gql`
  mutation SubscribeToPush($subscription: PushSubscriptionInput!) {
    subscribeToPush(subscription: $subscription)
  }
`;
const UNSUBSCRIBE = gql`mutation UnsubscribeFromPush($endpoint: String!) { unsubscribeFromPush(endpoint: $endpoint) }`;

/** Outcome of asking for push notifications. */
export type PushResult = 'granted' | 'denied' | 'unsupported' | 'failed';

const RESULT_MESSAGES: Record<PushResult, string | null> = {
  granted: null,
  denied: 'reminders.pushBlocked',
  unsupported: 'reminders.pushUnsupported',
  failed: 'reminders.pushFailed',
};

/** Translation key to show for a result (null for granted). Used by the plant page and Settings. */
export function pushResultMessage(result: PushResult): string | null {
  return result === 'unsupported' ? pushUnsupportedKey() : RESULT_MESSAGES[result];
}

/** iPhone and iPad only allow web push once the app is on the Home Screen, so say that instead of "this browser can't". */
export function pushUnsupportedKey(): string {
  return isIos() && !isStandalone() ? 'reminders.pushUnsupportedIos' : 'reminders.pushUnsupported';
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private swPush = inject(SwPush);
  private client: ApolloClient;
  private cachedVapidKey: string | null = null;
  private vapidRequest: Promise<string | null> | null = null;

  enabled = signal(false);
  /** False until the service worker has reported its subscription (true at once when push is unsupported). */
  known = signal(false);
  supported = this.swPush.isEnabled && typeof Notification !== 'undefined';

  constructor(gql: GraphQLClientService) {
    this.client = gql.client;
    // SwPush.subscription may never emit (no service worker, or no controller yet), so don't wait on it
    // unless permission is already granted; a timeout covers the case where it still stays silent.
    if (!this.swPush.isEnabled || this.permission() !== 'granted') this.known.set(true);
    else setTimeout(() => this.known.set(true), 3000);
    // Reflect existing subscription state on load
    this.swPush.subscription.subscribe({
      next: sub => {
        this.enabled.set(!!sub);
        this.known.set(true);
        // Re-send an existing subscription so the backend has it (idempotent upsert).
        if (sub && this.permission() === 'granted') void this.save(sub).catch(() => undefined);
      },
      error: () => this.known.set(true),
    });
  }

  /** Returns true if push is supported AND a service worker is registered. */
  isSupported(): boolean {
    return this.supported;
  }

  /** Warms the VAPID key cache so a later subscribe() can ask for permission straight away. */
  async prepare(): Promise<void> {
    try { await this.getVapidKey(); } catch { /* subscribe() retries */ }
  }

  /**
   * Asks the browser for permission, creates a subscription and posts it to
   * the backend. Call it from the tap itself: browsers ignore a permission
   * request that comes long after the user's action.
   */
  async subscribe(): Promise<PushResult> {
    if (!this.supported) return 'unsupported';
    if (this.permission() === 'denied') return 'denied';
    const vapid = await this.getVapidKey();
    if (!vapid) return 'failed';
    let sub: PushSubscription;
    try {
      sub = await this.swPush.requestSubscription({ serverPublicKey: vapid });
    } catch (err) {
      console.error('Push subscribe failed:', err);
      // Blocked in the prompt (or earlier) vs. dismissed / network error.
      return this.permission() === 'denied' ? 'denied' : 'failed';
    }
    try {
      await this.save(sub);
    } catch (err) {
      console.error('Saving push subscription failed:', err);
      // Don't leave a browser subscription the backend doesn't know about.
      await this.swPush.unsubscribe().catch(() => undefined);
      this.enabled.set(false);
      return 'failed';
    }
    this.enabled.set(true);
    return 'granted';
  }

  private async save(sub: PushSubscription): Promise<void> {
    const json: any = sub.toJSON();
    await this.client.mutate({
      mutation: SUBSCRIBE,
      variables: {
        subscription: { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth },
      },
    });
  }

  /** Returns true when this device is unsubscribed. */
  async unsubscribe(): Promise<boolean> {
    if (!this.swPush.isEnabled) return true;
    try {
      const sub = await firstValueFrom(this.swPush.subscription);
      const endpoint = sub?.endpoint;
      await this.swPush.unsubscribe();
      if (endpoint) {
        await this.client.mutate({ mutation: UNSUBSCRIBE, variables: { endpoint } });
      }
      this.enabled.set(false);
      return true;
    } catch (err) {
      console.error('Push unsubscribe failed:', err);
      return false;
    }
  }

  /** Subscribe to incoming push messages while the app is open. Routes the user to the URL in the payload. */
  onMessages(handler: (data: any) => void): void {
    if (!this.swPush.isEnabled) return;
    this.swPush.messages.subscribe(handler);
  }

  /** Subscribe to clicks on notifications that opened the app from the background. */
  onClicks(handler: (action: { action: string; notification: any }) => void): void {
    if (!this.swPush.isEnabled) return;
    this.swPush.notificationClicks.subscribe(handler);
  }

  /** The browser's notification permission, or null without the Notification API. */
  private permission(): NotificationPermission | null {
    return typeof Notification === 'undefined' ? null : Notification.permission;
  }

  /** One in-flight request is shared, so prepare() and an early tap do not fetch twice. */
  private getVapidKey(): Promise<string | null> {
    if (this.cachedVapidKey) return Promise.resolve(this.cachedVapidKey);
    this.vapidRequest ??= this.fetchVapidKey().finally(() => { this.vapidRequest = null; });
    return this.vapidRequest;
  }

  private async fetchVapidKey(): Promise<string | null> {
    try {
      const r = await this.client.query<{ vapidPublicKey: string | null }>({
        query: VAPID_QUERY,
        fetchPolicy: 'network-only',
      });
      this.cachedVapidKey = r.data?.vapidPublicKey ?? null;
      return this.cachedVapidKey;
    } catch (err) {
      console.error('Failed to fetch VAPID key:', err);
      return null;
    }
  }
}
