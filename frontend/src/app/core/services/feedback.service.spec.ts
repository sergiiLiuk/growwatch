import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackService } from './feedback.service';
import { GraphQLClientService } from './graphql-client.service';
import { AuthService } from './auth.service';
import { UserSettingsService } from './user-settings.service';

describe('FeedbackService', () => {
  const mutate = vi.fn();
  const query = vi.fn();
  const hiddenUntil = signal<Date | null>(null);
  let svc: FeedbackService;

  beforeEach(() => {
    mutate.mockReset(); query.mockReset(); hiddenUntil.set(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: GraphQLClientService, useValue: { client: { mutate, query } } },
        { provide: Router, useValue: { url: '/plants/42?tab=log' } },
        { provide: TranslocoService, useValue: { getActiveLang: () => 'da' } },
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
        { provide: UserSettingsService, useValue: { loaded: signal(true), feedbackStripHiddenUntil: hiddenUntil } },
      ],
    });
    svc = TestBed.inject(FeedbackService);
  });

  it('opens with an optional failed action and closes', () => {
    svc.open('logCare · network');
    expect(svc.isOpen()).toBe(true);
    expect(svc.failedAction()).toBe('logCare · network');
    svc.close();
    expect(svc.isOpen()).toBe(false);
    svc.open();
    expect(svc.failedAction()).toBeNull();
  });

  it('openReport puts the action and the error into the failed action', () => {
    svc.openReport({ action: 'logCare', detail: 'Network down' });
    expect(svc.failedAction()).toBe('logCare · Network down');
    svc.openReport({ action: 'loadPlants' });
    expect(svc.failedAction()).toBe('loadPlants');
  });

  it('builds technical details without the query string', () => {
    svc.open('saveSettings');
    const d = svc.technicalDetails();
    expect(d.page).toBe('/plants/42');
    expect(d.language).toBe('da');
    expect(d.failedAction).toBe('saveSettings');
    expect(d.viewport).toMatch(/^\d+×\d+$/);
    expect(d.appVersion).toBeTruthy();
  });

  it('sends the context only when details are included', async () => {
    mutate.mockResolvedValue({ data: { sendFeedback: true } });
    await svc.send('idea', '  More crops  ', true);
    expect(mutate.mock.calls[0][0].variables).toMatchObject({ type: 'idea', message: 'More crops', context: { page: '/plants/42' } });
    await svc.send('problem', 'Broken thing', false);
    expect(mutate.mock.calls[1][0].variables.context).toBeNull();
  });

  it('shows the strip unless hidden into the future', () => {
    expect(svc.stripVisible()).toBe(true);
    hiddenUntil.set(new Date(Date.now() + 86_400_000));
    expect(svc.stripVisible()).toBe(false);
    hiddenUntil.set(new Date(Date.now() - 1000));
    expect(svc.stripVisible()).toBe(true);
  });

  it('hideStrip hides at once and stores the server date', async () => {
    mutate.mockResolvedValue({ data: { hideFeedbackStrip: '2027-01-01T00:00:00.000Z' } });
    await svc.hideStrip();
    expect(hiddenUntil()?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('markAsked hides the Home card', async () => {
    query.mockResolvedValue({ data: { feedbackAskDue: true } });
    await svc.loadAskDue();
    expect(svc.askDue()).toBe(true);
    mutate.mockResolvedValue({ data: { markFeedbackAsked: true } });
    await svc.markAsked();
    expect(svc.askDue()).toBe(false);
  });
});
