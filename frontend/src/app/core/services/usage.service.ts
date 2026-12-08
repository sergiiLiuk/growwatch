import { DestroyRef, Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { STORAGE_KEYS } from '../constants/storage-keys';

/** Event names the backend accepts (backend/src/modules/usage/events.ts). */
export type UsageEvent =
  | 'page.home' | 'page.plants' | 'page.plant' | 'page.addPlanting' | 'page.beds' | 'page.calendar' | 'page.sow'
  | 'page.history' | 'page.forecast' | 'page.settings'
  | 'sow.sowTap' | 'sow.plantTap' | 'sow.yearCrop' | 'sow.frostChange' | 'sow.setupChange'
  | 'home.taskDone' | 'home.jobDone' | 'home.hideCaughtUp' | 'home.sowTap' | 'home.installTap' | 'home.installDismiss'
  | 'setup.started' | 'setup.finished' | 'setup.skipped'
  | 'plants.quickLog' | 'plants.quickLogBed' | 'plants.moveToBed' | 'plants.bedsNudgeAdd' | 'plants.bedsNudgeDismiss'
  | 'problem.openSheet' | 'problem.reported' | 'problem.resolved' | 'home.problemStillThere' | 'home.problemGone'
  | 'addPlanting.saved' | 'addPlanting.newBed';

/** How often the queue is sent. */
const FLUSH_MS = 30_000;
/** The backend takes at most 50 per call; extra events are dropped, not queued forever. */
const MAX_QUEUE = 50;

/**
 * First-party, cookieless usage counts: page types and a few key taps. Events wait
 * in memory and go out as one small request every 30 s, or when the tab is hidden
 * or closed (fetch keepalive). Nothing waits for it and failures are silent.
 */
@Injectable({ providedIn: 'root' })
export class UsageService {
  private queue: UsageEvent[] = [];
  private lastPage: UsageEvent | null = null;

  constructor() {
    const timer = setInterval(() => this.flush(), FLUSH_MS);
    const onHide = () => { if (document.visibilityState === 'hidden') this.flush(); };
    const onPageHide = () => this.flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    });
  }

  /** Records a tap on a key control. */
  track(event: UsageEvent) {
    if (this.queue.length < MAX_QUEUE) this.queue.push(event);
  }

  /** Records a page view; the same page twice in a row (e.g. a filter change) counts once. */
  page(event: UsageEvent) {
    if (event === this.lastPage) return;
    this.lastPage = event;
    this.track(event);
  }

  /** Sends the queue; signed-out visits are not recorded. */
  flush() {
    if (this.queue.length === 0) return;
    const events = this.queue;
    this.queue = [];
    let token: string | null = null;
    try { token = localStorage.getItem(STORAGE_KEYS.TOKEN); } catch { /* storage blocked */ }
    if (!token) return;
    try {
      void fetch(environment.backendHttpUrl, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: 'mutation TrackUsage($e: [String!]!) { trackUsage(events: $e) }', variables: { e: events } }),
      }).catch(() => {});
    } catch { /* never let usage counting break the app */ }
  }
}

/** The page type for a URL, or null for pages that aren't counted (sign-in, Admin, legal). */
export function pageEvent(url: string): UsageEvent | null {
  const [path, query = ''] = url.split('?');
  const p = path.replace(/\/+$/, '') || '/';
  if (p === '/') return 'page.home';
  if (p === '/plants') return 'page.plants';
  if (p === '/plants/new') return 'page.addPlanting';
  if (p === '/plants/places') return 'page.beds';
  if (p.startsWith('/plants/')) return 'page.plant';
  if (p === '/calendar') return new URLSearchParams(query).get('view') === 'sow' ? 'page.sow' : 'page.calendar';
  if (p === '/history') return 'page.history';
  if (p === '/forecast') return 'page.forecast';
  if (p === '/settings' || p.startsWith('/settings/')) return 'page.settings';
  return null;
}
