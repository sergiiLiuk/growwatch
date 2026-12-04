import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApolloClient, gql } from '@apollo/client/core';
import { TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { environment } from '../../../environments/environment';
import { GraphQLClientService } from './graphql-client.service';
import { ToastReport } from './toast.service';
import { AuthService } from './auth.service';
import { UserSettingsService } from './user-settings.service';

export type FeedbackType = 'problem' | 'idea' | 'other';

/** Technical details sent with a report (the server keeps only these keys). */
export interface FeedbackContext {
  appVersion?: string;
  page?: string;
  userAgent?: string;
  viewport?: string;
  language?: string;
  failedAction?: string;
}

/**
 * Early-access feedback: owns the dialog's open state (the shell hosts one
 * dialog; every entry point calls open()), sends reports, and remembers the
 * strip and Home-card answers.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private router = inject(Router);
  private transloco = inject(TranslocoService);
  private auth = inject(AuthService);
  private settings = inject(UserSettingsService);
  private apollo: ApolloClient = inject(GraphQLClientService).client;

  /** Build-time switch (EARLY_ACCESS on Vercel). */
  readonly earlyAccess = environment.earlyAccess;

  readonly isOpen = signal(false);
  /** Set when opened from a toast's Report button. */
  readonly failedAction = signal<string | null>(null);
  /** The Home "GrowWatch is new" card is due (server rule). */
  readonly askDue = signal(false);
  /** Superusers: reports with status new (Admin badge). */
  readonly newCount = signal(0);

  readonly stripVisible = computed(() => {
    if (!this.earlyAccess || !this.auth.isAuthenticated() || !this.settings.loaded()) return false;
    const until = this.settings.feedbackStripHiddenUntil();
    return !until || !dayjs(until).isAfter(dayjs());
  });

  open(failedAction?: string) {
    // The dialog lives in the signed-in shell; a Report tap elsewhere (e.g. sign-in) must not leave it pending.
    if (!this.auth.isAuthenticated()) return;
    this.failedAction.set(failedAction ?? null);
    this.isOpen.set(true);
  }

  /** Report from an error toast or a load-error panel: the failed action and its error go in the details. */
  openReport(r: ToastReport) {
    this.open(r.detail ? `${r.action} · ${r.detail}` : r.action);
  }

  close() { this.isOpen.set(false); }

  technicalDetails(): FeedbackContext {
    const details: FeedbackContext = {
      appVersion: environment.appVersion,
      page: this.router.url.split(/[?#]/)[0],
      userAgent: navigator.userAgent,
      viewport: `${window.innerWidth}×${window.innerHeight}`,
      language: this.transloco.getActiveLang(),
    };
    const failed = this.failedAction();
    if (failed) details.failedAction = failed;
    return details;
  }

  /** Throws on failure; the error message is a translation key when the server sent one. */
  async send(type: FeedbackType, message: string, includeDetails: boolean): Promise<void> {
    await this.apollo.mutate({
      mutation: gql`mutation SendFeedback($type: String!, $message: String!, $context: FeedbackContextInput) {
        sendFeedback(type: $type, message: $message, context: $context)
      }`,
      variables: { type, message: message.trim(), context: includeDetails ? this.technicalDetails() : null },
    });
  }

  /** ✕ on the strip: hidden at once on this device, for 14 days everywhere once the server answers. */
  async hideStrip(): Promise<void> {
    this.settings.feedbackStripHiddenUntil.set(dayjs().add(14, 'day').toDate());
    try {
      const res = await this.apollo.mutate<{ hideFeedbackStrip: string }>({ mutation: gql`mutation HideFeedbackStrip { hideFeedbackStrip }` });
      const until = res.data?.hideFeedbackStrip;
      if (until) this.settings.feedbackStripHiddenUntil.set(dayjs(until).toDate());
    } catch (err) {
      console.error('Failed to hide the early-access strip:', err); // stays hidden for this session
    }
  }

  async loadAskDue(): Promise<void> {
    try {
      const res = await this.apollo.query<{ feedbackAskDue: boolean }>({ query: gql`query FeedbackAskDue { feedbackAskDue }`, fetchPolicy: 'network-only' });
      this.askDue.set(!!res.data?.feedbackAskDue);
    } catch (err) {
      console.error('Failed to check the feedback card:', err);
    }
  }

  async markAsked(): Promise<void> {
    this.askDue.set(false);
    try {
      await this.apollo.mutate({ mutation: gql`mutation MarkFeedbackAsked { markFeedbackAsked }` });
    } catch (err) {
      console.error('Failed to save the feedback card answer:', err);
    }
  }

  async refreshNewCount(): Promise<void> {
    try {
      const res = await this.apollo.query<{ feedbackNewCount: number }>({ query: gql`query FeedbackNewCount { feedbackNewCount }`, fetchPolicy: 'network-only' });
      this.newCount.set(res.data?.feedbackNewCount ?? 0);
    } catch (err) {
      console.error('Failed to count new feedback:', err);
    }
  }
}
