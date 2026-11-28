import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushService, pushResultMessage } from './push.service';
import { GraphQLClientService } from './graphql-client.service';

describe('PushService', () => {
  let permission: NotificationPermission;
  let swPush: { isEnabled: boolean; subscription: Subject<PushSubscription | null>; requestSubscription: ReturnType<typeof vi.fn>; unsubscribe: ReturnType<typeof vi.fn> };
  let client: { query: ReturnType<typeof vi.fn>; mutate: ReturnType<typeof vi.fn> };

  const create = (isEnabled = true) => {
    swPush = { isEnabled, subscription: new Subject<PushSubscription | null>(), requestSubscription: vi.fn(), unsubscribe: vi.fn() };
    client = {
      query: vi.fn().mockResolvedValue({ data: { vapidPublicKey: 'vapid-key' } }),
      mutate: vi.fn().mockResolvedValue({ data: { subscribeToPush: true } }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: SwPush, useValue: swPush },
        { provide: GraphQLClientService, useValue: { client } },
      ],
    });
    return TestBed.inject(PushService);
  };

  beforeEach(() => {
    permission = 'default';
    vi.stubGlobal('Notification', { get permission() { return permission; } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('is unsupported without a service worker, and knows it at once', async () => {
    const push = create(false);
    expect(push.known()).toBe(true);
    expect(await push.subscribe()).toBe('unsupported');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('is unsupported without the Notification API', async () => {
    vi.stubGlobal('Notification', undefined);
    const push = create();
    expect(await push.subscribe()).toBe('unsupported');
  });

  it('reports blocked without asking when permission is already denied', async () => {
    permission = 'denied';
    const push = create();
    expect(await push.subscribe()).toBe('denied');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('subscribes, saves the subscription and reports granted', async () => {
    const push = create();
    swPush.requestSubscription.mockResolvedValue({
      toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }),
    });
    expect(await push.subscribe()).toBe('granted');
    expect(swPush.requestSubscription).toHaveBeenCalledWith({ serverPublicKey: 'vapid-key' });
    expect(client.mutate.mock.calls[0][0].variables).toEqual({
      subscription: { endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
    });
    expect(push.enabled()).toBe(true);
  });

  it('reports blocked when the user blocks the prompt', async () => {
    const push = create();
    swPush.requestSubscription.mockImplementation(async () => { permission = 'denied'; throw new Error('Permission denied'); });
    expect(await push.subscribe()).toBe('denied');
    expect(push.enabled()).toBe(false);
  });

  it('reports failed when the prompt is dismissed', async () => {
    const push = create();
    swPush.requestSubscription.mockRejectedValue(new Error('dismissed'));
    expect(await push.subscribe()).toBe('failed');
  });

  it('rolls back the browser subscription when the backend save fails', async () => {
    const push = create();
    swPush.unsubscribe.mockResolvedValue(undefined);
    swPush.requestSubscription.mockResolvedValue({ toJSON: () => ({ endpoint: 'e', keys: { p256dh: 'p', auth: 'a' } }) });
    client.mutate.mockRejectedValue(new Error('network'));
    expect(await push.subscribe()).toBe('failed');
    expect(swPush.unsubscribe).toHaveBeenCalled();
    expect(push.enabled()).toBe(false);
  });

  it('reports failed without a VAPID key', async () => {
    const push = create();
    client.query.mockResolvedValue({ data: { vapidPublicKey: null } });
    expect(await push.subscribe()).toBe('failed');
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('is known at once when permission is not granted', () => {
    const push = create();
    expect(push.known()).toBe(true);
  });

  it('treats the state as unknown until the service worker reports its subscription', () => {
    permission = 'granted';
    const push = create();
    expect(push.known()).toBe(false);
    swPush.subscription.next(null);
    expect(push.known()).toBe(true);
    expect(push.enabled()).toBe(false);
  });

  it('maps each result to a message key', () => {
    expect(pushResultMessage('granted')).toBeNull();
    expect(pushResultMessage('denied')).toBe('reminders.pushBlocked');
    expect(pushResultMessage('unsupported')).toBe('reminders.pushUnsupported');
    expect(pushResultMessage('failed')).toBe('reminders.pushFailed');
  });
});
