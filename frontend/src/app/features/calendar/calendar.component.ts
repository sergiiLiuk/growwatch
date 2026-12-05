import { Component, OnInit, DestroyRef, ElementRef, signal, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { forkJoin, map, Subscription } from 'rxjs';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SowPlantComponent } from './sow-plant.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import { PlantEventService, PlantEvent } from '../../core/services/plant-event.service';
import { PlantService, PlantType, Plant } from '../../core/services/plant.service';
import { PLANT_ACTION_META } from '../../core/constants/plant-actions';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { PlantActionService } from '../../core/services/plant-action.service';
import { ToastService, reportFor } from '../../core/services/toast.service';
import { canMarkDone, upcomingWindow } from '../../core/utils/calendar';
import { pluralKey } from '../../core/utils/plural';
import { EmptyStateComponent } from '../../shared/components/atoms/empty-state.component';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';

dayjs.extend(isoWeek);

interface DayCell {
  date: Date;
  iso: string; // YYYY-MM-DD
  weekdayKey: string;
  day: number;
  events: PlantEvent[];
  isToday: boolean;
  isSelected: boolean;
}

@Component({
  selector: 'app-calendar',
  imports: [SowPlantComponent, LoadingComponent, RouterLink, EmptyStateComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent],
  template: `
    <div class="gw-page !pt-0" gwPullToRefresh (gwPullRefresh)="reload()" *transloco="let t">

      <!-- Care (the week calendar) or Sow & plant: two equal halves, the current one in the main button green -->
      <nav class="mt-4 mb-1 grid grid-cols-2 gap-1 p-1 bg-white shadow-gw-sm rounded-2xl" [attr.aria-label]="t('calendar.title')">
          <a [routerLink]="[]" [queryParams]="{ view: null }" [attr.aria-current]="view() === 'care' ? 'page' : null" data-testid="cal-tab-care"
             class="min-h-11 px-3 inline-flex items-center justify-center rounded-xl text-body font-medium text-center transition-colors"
             [class.bg-gw-green-dark]="view() === 'care'" [class.text-white]="view() === 'care'"
             [class.text-gw-muted]="view() !== 'care'" [class.hover:bg-gw-surface-muted]="view() !== 'care'">{{ t('sow.tab.care') }}</a>
          <a [routerLink]="[]" [queryParams]="{ view: 'sow' }" [attr.aria-current]="view() === 'sow' ? 'page' : null" data-testid="cal-tab-sow"
             class="min-h-11 px-3 inline-flex items-center justify-center rounded-xl text-body font-medium text-center transition-colors"
             [class.bg-gw-green-dark]="view() === 'sow'" [class.text-white]="view() === 'sow'"
             [class.text-gw-muted]="view() !== 'sow'" [class.hover:bg-gw-surface-muted]="view() !== 'sow'">{{ t('sow.tab.sow') }}</a>
      </nav>

      @if (view() === 'sow') {
        <app-sow-plant />
      } @else {

      <!-- Persistent live region: announces a logged action (the visible undo bar is not live itself) -->
      <div class="sr-only" aria-live="polite" role="status">{{ liveMessage() }}</div>

      <!-- Sticky top: title + filters + week strip -->
      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">

      <!-- Header -->
      <div class="flex items-start justify-between mb-4">
        <div>
          <h1 class="text-page font-semibold text-gw-text flex items-center gap-2">
            {{ t('calendar.title') }} <span>🌱</span>
          </h1>
          <p class="mt-0.5 text-caption text-gw-muted">{{ monthLabel() }}</p>
        </div>
        <div class="flex items-center gap-2">
          @if (!isCurrentWeek()) {
            <button type="button" (click)="resetToThisWeek()"
                    class="min-h-11 px-3 bg-white shadow-gw-sm rounded-xl text-caption font-medium text-gw-green-dark">{{ t('calendar.today') }}</button>
          }
          <button type="button" (click)="prevWeek()"
                  class="min-w-11 min-h-11 flex items-center justify-center bg-white shadow-gw-sm rounded-xl text-gw-muted hover:text-gw-text transition-colors"
                  [attr.aria-label]="t('calendar.prevWeek')">
            <span class="text-body">‹</span>
          </button>
          <button type="button" (click)="nextWeek()"
                  class="min-w-11 min-h-11 flex items-center justify-center bg-white shadow-gw-sm rounded-xl text-gw-muted hover:text-gw-text transition-colors"
                  [attr.aria-label]="t('calendar.nextWeek')">
            <span class="text-body">›</span>
          </button>
        </div>
      </div>

      <!-- Type filter chips -->
      @if (availableTypes().length > 1) {
        <div class="flex gap-2 mb-3 overflow-x-auto pb-1 -mx-1 px-1" style="scrollbar-width:none">
          <button type="button" (click)="typeFilter.set('all')" [attr.aria-pressed]="typeFilter() === 'all'"
                  class="shrink-0 min-h-11 text-caption px-3 py-1.5 rounded-full border-[0.5px] transition-colors"
                  [class.bg-gw-green]="typeFilter() === 'all'"
                  [class.text-white]="typeFilter() === 'all'"
                  [class.border-gw-green]="typeFilter() === 'all'"
                  [class.bg-white]="typeFilter() !== 'all'"
                  [class.text-gw-muted]="typeFilter() !== 'all'"
                  [class.border-gw-border]="typeFilter() !== 'all'">
            {{ t('calendar.filterAll') }}
          </button>
          @for (entry of availableTypes(); track entry.type) {
            <button type="button" (click)="typeFilter.set(entry.type)" [attr.aria-pressed]="typeFilter() === entry.type"
                    class="shrink-0 min-h-11 text-caption px-3 py-1.5 rounded-full border-[0.5px] flex items-center gap-1.5 transition-colors"
                    [class.bg-gw-green]="typeFilter() === entry.type"
                    [class.text-white]="typeFilter() === entry.type"
                    [class.border-gw-green]="typeFilter() === entry.type"
                    [class.bg-white]="typeFilter() !== entry.type"
                    [class.text-gw-muted]="typeFilter() !== entry.type"
                    [class.border-gw-border]="typeFilter() !== entry.type">
              <span>{{ getStyle(entry.type).emoji }}</span>
              <span>{{ getTypeLabel(entry.type) }}</span>
            </button>
          }
        </div>
      }

      <!-- Week strip -->
      <div class="grid grid-cols-7 gap-0.5 -mx-2 mb-4">
        @for (cell of weekCells(); track cell.iso) {
          <button type="button" (click)="selectDay(cell.date)"
                  class="rounded-xl min-h-11 py-2 flex flex-col items-center justify-center gap-1 transition-colors"
                  [class.bg-gw-green]="cell.isSelected"
                  [class.text-white]="cell.isSelected"
                  [class.bg-white]="!cell.isSelected"
                  [class.text-gw-text]="!cell.isSelected"
                  [class.ring-2]="cell.isToday && !cell.isSelected"
                  [class.ring-gw-green]="cell.isToday && !cell.isSelected"
                  [attr.aria-current]="cell.isToday ? 'date' : null">
            @if (cell.isToday) { <span class="sr-only">{{ t('calendar.today') }}</span> }
            <span class="text-caption uppercase tracking-wider" [class.text-white]="cell.isSelected" [class.text-gw-muted]="!cell.isSelected">{{ t('calendar.weekday.' + cell.weekdayKey) }}</span>
            <span class="text-lead font-semibold tabular-nums">{{ cell.day }}</span>
            <span class="flex gap-0.5 h-1.5">
              @for (e of dayDots(cell); track e) {
                <span class="w-1 h-1 rounded-full" [class]="dotClass(e, cell.isSelected)"></span>
              }
            </span>
          </button>
        }
      </div>

      <!-- /sticky wrapper -->
      </div>

      <!-- Loading -->
      @if (loading() && !loadedOnce()) {
        <app-loading />
      }
      @if (!loading() && loadError()) {
        <app-load-error (retry)="reload()" />
      }

      <!-- Selected day events -->
      @if (loadedOnce() && !loadError()) {
        <div class="mb-3 bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="flex items-center justify-between px-4 py-2.5 bg-gw-surface-muted">
            <span #dayHeading tabindex="-1" class="text-caption font-semibold text-gw-green-dark outline-none">{{ selectedDayLabel() }}</span>
            <span class="text-caption text-gw-muted">{{ selectedDayCountLabel() }}</span>
          </div>
          @if (selectedDayEvents().length === 0) {
            <p class="text-caption text-gw-muted text-center py-6">{{ t('calendar.noEventsThisDay') }}</p>
          } @else {
            <div class="divide-y divide-gw-border">
              @for (e of selectedDayEvents(); track e.id) {
                <div class="flex flex-wrap items-center" [attr.data-testid]="'cal-row-' + e.id">
                  <a [routerLink]="['/plants', e.plantId]"
                     class="flex flex-1 min-w-0 items-center gap-3 pl-4 pr-3 py-3 hover:bg-gw-surface-muted transition-colors">
                    <!-- Plant icon with the action as a small badge on its corner -->
                    <div class="relative w-10 h-10 rounded-full flex items-center justify-center text-title shrink-0"
                         [class]="getStyle(e.plantType).bg" aria-hidden="true">
                      {{ getStyle(e.plantType).emoji }}
                      <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white flex items-center justify-center text-caption leading-none"
                            [class]="actionBg(e.type)">{{ actionEmoji(e.type) }}</span>
                    </div>
                    <div class="flex-1 min-w-0">
                      <div class="text-small font-semibold text-gw-text truncate">{{ e.plantName }} · {{ cropLabelFor(e) }}</div>
                      <!-- Status as text: done (green), overdue (red), or coming up at its time -->
                      @if (statusOf(e) === 'completed') {
                        <div class="text-caption text-gw-green-dark truncate" data-testid="cal-row-status">✓ {{ t('plantDetail.logged.' + e.type) }} <span class="tabular-nums">{{ formatTime(e.scheduledAt) }}</span></div>
                      } @else if (isOverdue(e)) {
                        <div class="text-caption text-gw-red-dark truncate" data-testid="cal-row-status">{{ t('plantDetail.action.' + e.type) }} · {{ t('calendar.overdue') }}</div>
                      } @else {
                        <div class="text-caption text-gw-muted truncate" data-testid="cal-row-status">{{ t('plantDetail.action.' + e.type) }} · <span class="tabular-nums">{{ formatTime(e.scheduledAt) }}</span></div>
                      }
                    </div>
                  </a>
                  @if (isDone(e)) {
                    <span class="basis-full flex flex-wrap items-center gap-x-2 px-4 pb-2 text-small text-gw-green-dark" data-testid="cal-undo-bar">
                      <span aria-hidden="true">{{ actionEmoji(e.type) }}</span> {{ t('plantDetail.logged.' + e.type) }} <span aria-hidden="true">·</span>
                      <button type="button" [id]="'cal-undo-' + e.id" (click)="undo()" class="min-h-11 px-2 font-medium underline underline-offset-2">{{ t('common.undo') }}</button>
                    </span>
                  } @else if (canDone(e)) {
                    <button type="button" (click)="markDone(e)" [disabled]="busy().has(e.id)"
                            [attr.aria-busy]="busy().has(e.id)"
                            [attr.aria-label]="t('calendar.doneFor', { name: e.plantName })"
                            class="btn-primary px-3 mr-3 shrink-0">
                      <span aria-hidden="true">{{ actionEmoji(e.type) }}</span> {{ t('plantDetail.action.' + e.type) }}
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- Upcoming next 7 days -->
      @if (loadedOnce() && !loadError()) {
        <div class="mt-6">
          <div class="flex items-center justify-between mb-2">
            <div class="text-caption text-gw-muted font-medium uppercase tracking-wide">{{ t('calendar.upcomingTitle') }}</div>
            <span class="text-caption text-gw-muted">{{ t('calendar.upcomingSubtitle') }}</span>
          </div>
          @if (upcomingEvents().length === 0) {
            <app-empty-state emoji="📅" [title]="t('calendar.noUpcomingTitle')" [subtitle]="t('calendar.noUpcomingBody')" />
          } @else {
            <div class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border">
              @for (e of upcomingEvents(); track e.id) {
                <a [routerLink]="['/plants', e.plantId]"
                   class="flex items-center gap-3 px-4 py-3 hover:bg-gw-surface-muted transition-colors">
                  <div class="text-center shrink-0 w-12">
                    <div class="text-caption text-gw-muted uppercase">{{ formatMonthShort(e.scheduledAt) }} {{ e.scheduledAt.getDate() }}</div>
                    <div class="text-caption text-gw-muted mt-0.5">{{ formatWeekdayShort(e.scheduledAt) }}</div>
                  </div>
                  <div class="relative w-9 h-9 rounded-full flex items-center justify-center text-title shrink-0"
                       [class]="getStyle(e.plantType).bg" aria-hidden="true">
                    {{ getStyle(e.plantType).emoji }}
                    <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full ring-2 ring-white flex items-center justify-center text-caption leading-none"
                          [class]="actionBg(e.type)">{{ actionEmoji(e.type) }}</span>
                  </div>
                  <div class="flex-1 min-w-0">
                    <div class="text-caption font-semibold text-gw-text truncate">{{ t('plantDetail.action.' + e.type) }}</div>
                    <div class="text-caption text-gw-muted truncate">{{ e.plantName }} · {{ cropLabelFor(e) }}</div>
                  </div>
                  <div class="text-caption text-gw-muted tabular-nums shrink-0">{{ formatTime(e.scheduledAt) }}</div>
                </a>
              }
            </div>
          }
        </div>
      }
      }
    </div>
  `,
})
export class CalendarComponent implements OnInit {
  private eventService = inject(PlantEventService);
  private plantService = inject(PlantService);
  private transloco = inject(TranslocoService);
  private actions = inject(PlantActionService);
  private toast = inject(ToastService);

  /** Active language; read inside computed labels so they re-render on a language change. */
  private lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  private route = inject(ActivatedRoute);
  /** Care (the week calendar) or Sow & plant, from ?view=sow so Home can link straight to it. */
  view = toSignal(this.route.queryParamMap.pipe(map(p => (p.get('view') === 'sow' ? 'sow' : 'care') as 'sow' | 'care')),
    { initialValue: this.route.snapshot.queryParamMap.get('view') === 'sow' ? 'sow' : 'care' });

  // Window: ISO Monday of the visible week
  weekStart = signal<Date>(dayjs().startOf('isoWeek').toDate());
  selectedDate = signal<Date>(dayjs().startOf('day').toDate());
  typeFilter = signal<PlantType | 'all'>('all');

  events = signal<PlantEvent[]>([]);
  loading = signal(false);
  /** True after the first successful load; later reloads keep the content (and keyboard focus) in place. */
  loadedOnce = signal(false);
  upcoming = signal<PlantEvent[]>([]);
  loadError = signal(false);

  /** Distinct plant types present in the user's collection. */
  availableTypes = computed(() => {
    const counts = new Map<PlantType, number>();
    for (const p of this.plantService.plants()) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => this.getTypeLabel(a.type).localeCompare(this.getTypeLabel(b.type)));
  });

  /** Events filtered by the current type chip. */
  private filteredEvents = computed(() => {
    const tf = this.typeFilter();
    return tf === 'all' ? this.events() : this.events().filter(e => e.plantType === tf);
  });

  weekCells = computed<DayCell[]>(() => {
    const start = dayjs(this.weekStart());
    const today = dayjs().startOf('day');
    const sel = dayjs(this.selectedDate()).startOf('day');
    return Array.from({ length: 7 }, (_, i) => {
      const d = start.add(i, 'day');
      const iso = d.format('YYYY-MM-DD');
      const dayEvents = this.filteredEvents().filter(e => dayjs(e.scheduledAt).format('YYYY-MM-DD') === iso);
      return {
        date: d.toDate(),
        iso,
        weekdayKey: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'][i],
        day: d.date(),
        events: dayEvents,
        isToday: d.isSame(today, 'day'),
        isSelected: d.isSame(sel, 'day'),
      };
    });
  });

  selectedDayEvents = computed(() => {
    const iso = dayjs(this.selectedDate()).format('YYYY-MM-DD');
    return this.filteredEvents().filter(e => dayjs(e.scheduledAt).format('YYYY-MM-DD') === iso);
  });

  /** Next 7 days (loaded separately from the visible week), only 'upcoming', capped to 6 items. */
  upcomingEvents = computed(() => {
    const tf = this.typeFilter();
    return this.upcoming()
      .filter(e => e.status === 'upcoming' && (tf === 'all' || e.plantType === tf))
      .slice(0, 6);
  });

  isCurrentWeek = computed(() => dayjs(this.weekStart()).isSame(dayjs().startOf('isoWeek'), 'day'));

  ngOnInit() {
    this.load();
  }

  /** Pull-to-refresh entry point. */
  reload() { this.clearUndo(); this.load(); }

  private loadSub?: Subscription;

  private load() {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    const from = dayjs(this.weekStart()).startOf('day').toDate();
    const to = dayjs(this.weekStart()).add(6, 'day').endOf('day').toDate();
    const w = upcomingWindow();
    this.loadSub = forkJoin({
      week: this.eventService.list(from, to),
      upcoming: this.eventService.list(w.from, w.to),
    }).subscribe({
      next: ({ week, upcoming }) => {
        this.events.set(week);
        this.upcoming.set(upcoming);
        this.handled.set(new Set());
        this.loadError.set(false);
        this.loadedOnce.set(true);
        this.loading.set(false);
      },
      error: err => { console.error('Failed to load plant events:', err); this.loadError.set(true); this.loading.set(false); },
    });
  }

  // ── Done / Undo ───────────────────────────────────────────────────────────

  busy = signal<Set<string>>(new Set());
  /** The just-logged reminder row and its action id, shown as "Watered · Undo" for 5 s. */
  logged = signal<{ eventId: string; actionId: string; type: string } | null>(null);
  /** Reminder ids logged since the last load; their rows stay stale until the reload, so no second Done. */
  handled = signal(new Set<string>());
  private undoTimer?: ReturnType<typeof setTimeout>;
  private dayHeading = viewChild<ElementRef<HTMLElement>>('dayHeading');

  constructor() {
    inject(DestroyRef).onDestroy(() => { clearTimeout(this.undoTimer); this.loadSub?.unsubscribe(); });
  }

  /** Event ids are `reminder-<reminderId>-<iso>`; the reminder id has no dashes. */
  private reminderKey(e: PlantEvent): string { return e.id.split('-')[1] ?? e.id; }

  liveMessage = computed(() => {
    this.lang();
    const l = this.logged();
    return l ? this.transloco.translate('plantDetail.logged.' + l.type) : '';
  });

  canDone(e: PlantEvent) { return !this.handled().has(this.reminderKey(e)) && canMarkDone(e); }

  /** Hide the undo bar and stop its timer; keep keyboard focus on the page if it was on Undo. */
  private clearUndo() {
    clearTimeout(this.undoTimer);
    if (!this.logged()) return;
    const hadFocus = (document.activeElement?.id ?? '').startsWith('cal-undo-');
    this.logged.set(null);
    if (hadFocus) setTimeout(() => this.dayHeading()?.nativeElement.focus(), 0);
  }
  isDone(e: PlantEvent) { return this.logged()?.eventId === e.id; }
  /** Status shown on the row: the just-logged reminder reads as completed until the reload. */
  statusOf(e: PlantEvent) { return this.isDone(e) ? 'completed' : e.status; }

  private setBusy(id: string, on: boolean) {
    this.busy.update(s => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  }

  markDone(e: PlantEvent) {
    if (this.busy().has(e.id)) return;
    this.setBusy(e.id, true);
    this.actions.log(e.plantId, e.type).subscribe({
      next: a => {
        this.setBusy(e.id, false);
        this.clearUndo();
        this.handled.update(h => new Set(h).add(this.reminderKey(e)));
        this.logged.set({ eventId: e.id, actionId: a.id, type: e.type });
        setTimeout(() => document.getElementById('cal-undo-' + e.id)?.focus(), 0);
        this.undoTimer = setTimeout(() => { this.clearUndo(); this.load(); }, 5000);
      },
      error: err => {
        console.error('Failed to log from the calendar:', err);
        this.setBusy(e.id, false);
        this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));
      },
    });
  }

  undo() {
    const l = this.logged();
    if (!l) return;
    this.clearUndo();
    this.actions.remove(l.actionId).subscribe({
      next: () => this.load(),
      error: err => { console.error('Undo failed:', err); this.toast.error('common.deleteFailed'); this.load(); },
    });
  }

  prevWeek() {
    this.weekStart.set(dayjs(this.weekStart()).subtract(7, 'day').toDate());
    this.selectedDate.set(this.weekStart());
    this.clearUndo();
    this.load();
  }

  nextWeek() {
    this.weekStart.set(dayjs(this.weekStart()).add(7, 'day').toDate());
    this.selectedDate.set(this.weekStart());
    this.clearUndo();
    this.load();
  }

  resetToThisWeek() {
    this.weekStart.set(dayjs().startOf('isoWeek').toDate());
    this.selectedDate.set(dayjs().startOf('day').toDate());
    this.clearUndo();
    this.load();
  }

  selectDay(d: Date) { this.selectedDate.set(d); }

  // ── Labels ────────────────────────────────────────────────────────────────

  monthLabel = computed(() => {
    this.lang();
    const label = dayjs(this.selectedDate()).format('MMMM YYYY');
    return label.charAt(0).toUpperCase() + label.slice(1);
  });

  selectedDayLabel(): string {
    const d = dayjs(this.selectedDate());
    return d.format('dddd, D MMM');
  }

  selectedDayCountLabel(): string {
    const n = this.selectedDayEvents().length;
    return this.transloco.translate(pluralKey('calendar.eventCount', n), { n });
  }

  formatTime(d: Date): string { return dayjs(d).format('HH:mm'); }
  formatMonthShort(d: Date): string { return dayjs(d).format('MMM'); }
  formatWeekdayShort(d: Date): string { return dayjs(d).format('ddd'); }

  // ── Visual helpers ────────────────────────────────────────────────────────

  /** First 3 events worth of dots for the week strip. */
  dayDots(cell: DayCell): PlantEvent[] {
    return cell.events.slice(0, 3);
  }

  dotClass(e: PlantEvent, onSelected: boolean): string {
    if (onSelected) return 'bg-white';
    if (e.status === 'upcoming') return 'bg-gw-amber';
    return 'bg-gw-green';
  }

  /** A care reminder from an earlier day that has not been done (as on Home: today's reads as due today). */
  isOverdue(e: PlantEvent): boolean {
    return e.status === 'upcoming' && !this.isDone(e) && dayjs(e.scheduledAt).isBefore(dayjs().startOf('day'));
  }

  actionEmoji(type: string): string { return PLANT_ACTION_META[type as keyof typeof PLANT_ACTION_META]?.emoji ?? '•'; }
  actionBg(type: string): string { return PLANT_ACTION_META[type as keyof typeof PLANT_ACTION_META]?.iconBg ?? 'bg-gw-surface-muted'; }
  getStyle(type: PlantType) { return PLANT_TYPE_STYLE[type] ?? { emoji: '🌿', bg: 'bg-green-50' }; }
  getTypeLabel(type: PlantType): string { return this.plantService.getTypeLabel(type); }
  private plantsById = computed(() => new Map<string, Plant>([...this.plantService.plants(), ...this.plantService.archivedPlants()].map(p => [p.id, p])));
  cropLabelFor(e: PlantEvent): string {
    const plant = this.plantsById().get(e.plantId);
    return plant ? this.plantService.cropLabel(plant) : this.getTypeLabel(e.plantType);
  }
}
