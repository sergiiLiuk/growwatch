import { Component, computed, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { Funnel, FunnelStage } from '../../core/services/admin.service';

const SIGNUP_TARGET = 100;

interface FunnelRow {
  labelKey: string;
  /** "12" for sign-ups, "3 / 10" for the rates. */
  value: string;
  /** Rounded percentage; '—' for an empty denominator; '' for sign-ups (no rate). */
  rate: string;
  target: string;
  met: boolean;
  pending: number;
}

function stageRow(labelKey: string, s: FunnelStage): FunnelRow {
  const rate = s.of > 0 ? Math.round((s.count / s.of) * 100) : null;
  return {
    labelKey,
    value: `${s.count} / ${s.of}`,
    rate: rate === null ? '—' : `${rate}%`,
    target: `${Math.round(s.target * 100)}%`,
    met: s.of > 0 && s.count / s.of >= s.target,
    pending: s.pending,
  };
}

/** The launch funnel: sign-ups, activation, retention and Pro interest, with the most wanted Pro features. */
@Component({
  selector: 'app-funnel-card',
  imports: [TranslocoDirective],
  template: `
    <section class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t">
      <h2 class="text-body font-medium text-gw-text">
        {{ t('admin.funnel.title') }}
        <span class="text-small text-gw-muted font-normal">· {{ t('admin.funnel.since', { date: since() }) }}</span>
      </h2>

      <ul class="mt-3 flex flex-col">
        @for (r of rows(); track r.labelKey) {
          <li class="py-2 border-b border-gw-border last:border-b-0">
            <div class="flex items-baseline gap-3">
              <span class="flex-1 text-small font-medium text-gw-text">{{ t(r.labelKey) }}</span>
              <span class="text-small text-gw-text">{{ r.value }}</span>
              @if (r.rate) {
                <span class="text-small font-medium text-gw-text w-12 text-right">{{ r.rate }}</span>
              }
            </div>
            <div class="flex items-center gap-2 text-caption text-gw-muted">
              <span>{{ t('admin.funnel.target', { n: r.target }) }}</span>
              @if (r.met) {
                <span class="text-gw-green-dark font-medium"><span aria-hidden="true">✓</span><span class="sr-only">{{ t('admin.funnel.met') }}</span></span>
              }
              @if (r.pending > 0) {
                <span>· {{ r.pending === 1 ? t('admin.funnel.pendingOne') : t('admin.funnel.pending', { n: r.pending }) }}</span>
              }
            </div>
          </li>
        }
      </ul>

      <div class="mt-4 text-caption text-gw-muted font-medium uppercase tracking-wide">{{ t('admin.funnel.mostWanted') }}</div>
      @if (features().length) {
        <ul class="mt-1 flex flex-col">
          @for (f of features(); track f.key) {
            <li class="flex items-baseline gap-3 py-1 text-small">
              <span class="flex-1 text-gw-text">{{ t(f.labelKey) }}</span>
              <span class="text-gw-text font-medium">{{ f.count }}</span>
            </li>
          }
        </ul>
      } @else {
        <p class="mt-1 py-1 text-small text-gw-muted">{{ t('admin.funnel.noWaitlist') }}</p>
      }

      <div class="mt-4 text-caption text-gw-muted font-medium uppercase tracking-wide">{{ t('admin.funnel.wishes') }}</div>
      @if (wishes().length) {
        <ul class="mt-1 flex flex-col">
          @for (w of wishes(); track $index) {
            <li class="py-2 border-b border-gw-border last:border-b-0">
              <p class="text-small text-gw-text whitespace-pre-line break-words">{{ w.text }}</p>
              <p class="text-caption text-gw-muted">{{ w.date }}@if (w.locale) { · {{ w.locale }}}</p>
            </li>
          }
        </ul>
      } @else {
        <p class="mt-1 py-1 text-small text-gw-muted">{{ t('admin.funnel.noWishes') }}</p>
      }

      <div class="mt-4 text-caption text-gw-muted font-medium uppercase tracking-wide">{{ t('admin.funnel.otherCrops') }}</div>
      @if (otherCrops().length) {
        <ul class="mt-1 flex flex-col">
          @for (c of otherCrops(); track c.name) {
            <li class="flex items-baseline gap-3 py-1 text-small">
              <span class="flex-1 text-gw-text break-words">{{ c.name }}</span>
              <span class="text-gw-text font-medium">{{ c.count }}</span>
            </li>
          }
        </ul>
      } @else {
        <p class="mt-1 py-1 text-small text-gw-muted">{{ t('admin.funnel.noOtherCrops') }}</p>
      }
    </section>
  `,
})
export class FunnelCardComponent {
  readonly funnel = input.required<Funnel>();

  readonly since = computed(() => dayjs(this.funnel().start).format('D MMM YYYY'));

  readonly rows = computed<FunnelRow[]>(() => {
    const f = this.funnel();
    return [
      {
        labelKey: 'admin.funnel.signups',
        value: String(f.signups),
        rate: '',
        target: String(SIGNUP_TARGET),
        met: f.signups >= SIGNUP_TARGET,
        pending: 0,
      },
      stageRow('admin.funnel.activation', f.activation),
      stageRow('admin.funnel.retention', f.retention),
      stageRow('admin.funnel.proInterest', f.proInterest),
    ];
  });

  readonly features = computed(() =>
    this.funnel().topFeatures.map(t => ({
      key: t.feature ?? 'none',
      labelKey: t.feature ? `pro.feature.${t.feature}` : 'admin.funnel.noAnswer',
      count: t.count,
    })),
  );

  readonly otherCrops = computed(() => this.funnel().topOtherCrops ?? []);

  readonly wishes = computed(() =>
    (this.funnel().wishes ?? []).map(w => ({ text: w.text, locale: w.locale, date: dayjs(w.joinedAt).format('D MMM YYYY') })),
  );
}
