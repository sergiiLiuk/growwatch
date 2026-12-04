import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { AdminService, FEEDBACK_PAGE, FeedbackFilter, FeedbackItem } from '../../core/services/admin.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';

/** Admin › Feedback: reports newest first, filtered New / Done / All, with Mark done / Mark new. */
@Component({
  selector: 'app-feedback-list',
  imports: [TranslocoDirective, LoadErrorComponent],
  template: `
    <section id="feedback" class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4" *transloco="let t">
      <h2 class="text-body font-medium text-gw-text mb-3">{{ t('admin.feedback.title') }}</h2>
      <div class="flex gap-2 mb-3" role="group" [attr.aria-label]="t('admin.feedback.title')">
        @for (f of filters; track f) {
          <button type="button" (click)="setFilter(f)" [attr.aria-pressed]="filter() === f"
                  class="min-h-11 min-w-11 px-3 rounded-xl text-small border border-gw-border"
                  [class.bg-gw-green-light]="filter() === f" [class.text-gw-green-dark]="filter() === f">{{ t('admin.feedback.filter.' + f) }}</button>
        }
      </div>

      @if (loadError()) {
        <app-load-error (retry)="reload()" />
      } @else if (items().length === 0 && !loading()) {
        <p class="text-small text-gw-muted">{{ t('admin.feedback.empty') }}</p>
      }
      <ul class="divide-y divide-gw-border">
        @for (it of items(); track it.id) {
          <li class="py-3">
            <div class="flex flex-wrap items-center gap-2 text-small">
              <span class="rounded-full px-2 py-0.5 font-medium"
                    [class.bg-gw-red-light]="it.type === 'problem'" [class.text-gw-red-dark]="it.type === 'problem'"
                    [class.bg-gw-green-light]="it.type !== 'problem'" [class.text-gw-green-dark]="it.type !== 'problem'">{{ t('feedback.type.' + it.type) }}</span>
              <a [href]="'mailto:' + it.email" class="text-gw-green-dark underline break-all">{{ it.email }}</a>
              <span class="text-gw-muted tabular-nums">{{ when(it.createdAt) }}</span>
            </div>
            <p class="text-body text-gw-text mt-2 whitespace-pre-line break-words">{{ it.message }}</p>
            <details class="mt-1">
              <summary class="text-small text-gw-muted cursor-pointer py-3">{{ t('admin.feedback.details') }}</summary>
              @if (it.context) {
                <dl class="text-small text-gw-muted grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  @for (row of contextRows(it); track row.key) {
                    <dt class="font-medium">{{ t('feedback.detail.' + row.key) }}</dt><dd class="break-all">{{ row.value }}</dd>
                  }
                </dl>
              } @else {
                <p class="text-small text-gw-muted">{{ t('admin.feedback.noDetails') }}</p>
              }
            </details>
            <button type="button" class="btn-text mt-1" [disabled]="busy() === it.id" (click)="toggle(it)">
              {{ it.status === 'new' ? t('admin.feedback.markDone') : t('admin.feedback.markNew') }}
            </button>
          </li>
        }
      </ul>
      @if (hasMore()) {
        <button type="button" class="btn-secondary w-full mt-2" [disabled]="loading()" (click)="loadMore()">{{ t('admin.feedback.loadMore') }}</button>
      }
    </section>
  `,
})
export class FeedbackListComponent implements OnInit {
  private admin = inject(AdminService);
  private feedbackService = inject(FeedbackService);

  readonly filters: FeedbackFilter[] = ['new', 'done', 'all'];
  filter = signal<FeedbackFilter>('new');
  items = signal<FeedbackItem[]>([]);
  loading = signal(false);
  hasMore = signal(false);
  busy = signal<string | null>(null);
  loadError = signal(false);
  /** Answers from an earlier filter or page are ignored. */
  private loadSeq = 0;

  ngOnInit() {
    this.load();
    void this.feedbackService.refreshNewCount();
  }

  setFilter(f: FeedbackFilter) {
    if (f === this.filter()) return;
    this.filter.set(f);
    this.reload();
  }

  reload() {
    this.items.set([]);
    this.load();
  }

  loadMore() { this.load(this.items().length); }

  private load(offset = 0) {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.loadError.set(false);
    this.admin.feedback(this.filter(), offset).subscribe({
      next: list => {
        if (seq !== this.loadSeq) return;
        this.items.update(cur => {
          if (offset === 0) return list;
          // New reports arriving between pages shift the offset; skip repeats.
          const seen = new Set(cur.map(x => x.id));
          return [...cur, ...list.filter(x => !seen.has(x.id))];
        });
        this.hasMore.set(list.length === FEEDBACK_PAGE);
        this.loading.set(false);
      },
      error: err => {
        if (seq !== this.loadSeq) return;
        console.error('Failed to load feedback:', err);
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  toggle(it: FeedbackItem) {
    this.busy.set(it.id);
    this.admin.setFeedbackStatus(it.id, it.status === 'new' ? 'done' : 'new').subscribe({
      next: updated => {
        this.busy.set(null);
        this.items.update(list => this.filter() === 'all'
          ? list.map(x => (x.id === updated.id ? updated : x))
          : list.filter(x => x.id !== updated.id));
        void this.feedbackService.refreshNewCount();
      },
      error: err => { console.error('Failed to update feedback:', err); this.busy.set(null); },
    });
  }

  contextRows(it: FeedbackItem) {
    return Object.entries(it.context ?? {}).filter(([k, v]) => k !== '__typename' && !!v).map(([key, value]) => ({ key, value: String(value) }));
  }

  when(iso: string) { return dayjs(iso).format('D MMM YYYY HH:mm'); }
}
