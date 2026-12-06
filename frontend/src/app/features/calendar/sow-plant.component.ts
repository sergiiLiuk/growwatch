import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { PlantService, PlantType } from '../../core/services/plant.service';
import { SowingService } from '../../core/services/sowing.service';
import { UsageService } from '../../core/services/usage.service';
import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { formatPlantedDate } from '../../core/utils/planting';
import { intlLocale } from '../../core/utils/device-locale';
import { pluralKey } from '../../core/utils/plural';
import {
  GrowingSetup, SOWING_CROPS, SowStep, SowWindow, cropWindows, lastFrostIn, sowingOverview, weeksLeft, windowProgress, yearSegments,
} from '../../core/utils/sowing';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';

/**
 * Calendar → Sow & plant: what to sow and plant now, here, counted from the
 * last frost date and the growing setup. Each row's button opens Add planting
 * with the crop filled in.
 */
@Component({
  selector: 'app-sow-plant',
  imports: [NgTemplateOutlet, RouterLink, TranslocoDirective, LoadingComponent],
  template: `
    <div *transloco="let t" class="pt-2">
      @if (!sowing.settings() && sowing.loading()) {
        <app-loading />
      } @else {
        <!-- What the dates count from -->
        <div class="mb-4 text-small text-gw-muted" data-testid="sow-basis">
          <!-- Text on the left, Change on the right, so wrapping never leaves a gap in the sentence -->
          <div class="flex items-center gap-2">
            <p class="flex-1 min-w-0">{{ t('sow.lastFrost', { date: lastFrostLabel() }) }} · {{ t('sow.setup.' + sowing.setup()) }}</p>
            <button type="button" class="btn-text min-h-11 px-1 shrink-0" (click)="editing.set(!editing())" [attr.aria-expanded]="editing()">{{ t('sow.change') }}</button>
          </div>
          @if (sowing.settings()?.lastFrostSource === 'default') {
            <p class="mt-1" data-testid="sow-no-location">
              {{ t('sow.noLocation') }} <a routerLink="/settings/location" class="underline font-medium">{{ t('sow.setLocation') }}</a>
            </p>
          }
          @if (sowing.settings()?.lastFrostSource === 'mild') {
            <p class="mt-1 text-gw-amber-dark" data-testid="sow-mild">{{ t('sow.lastFrostSource.mild') }}</p>
          }
          @if (editing()) {
            <div class="mt-2 bg-white shadow-gw-sm rounded-2xl p-4 flex flex-col gap-4">
              <p class="text-small">{{ t('sow.lastFrostSource.' + (sowing.settings()?.lastFrostSource ?? 'default')) }}</p>
              <div class="flex flex-wrap items-end gap-2">
                <label class="flex flex-col gap-1 text-small text-gw-text">
                  {{ t('sow.ownDate') }}
                  <input type="date" id="sow-last-frost" class="min-h-11 px-3 rounded-xl border border-gw-border-strong bg-white text-body"
                         [value]="frostInputValue()" (change)="saveFrost($any($event.target).value)" />
                </label>
                @if (sowing.settings()?.lastFrostSource === 'override') {
                  <button type="button" class="btn-text" (click)="sowing.setLastFrost(null)">{{ t('sow.useEstimate') }}</button>
                }
              </div>
              <fieldset>
                <legend class="text-small font-medium text-gw-text mb-2">{{ t('sow.setup.question') }}</legend>
                <ng-container *ngTemplateOutlet="setupChoices" />
              </fieldset>
            </div>
          }
        </div>

        <!-- Asked once: where do you grow? -->
        @if (askSetup()) {
          <div class="mb-5 bg-white shadow-gw-sm rounded-2xl p-5 border border-gw-green" data-testid="sow-setup">
            <p class="font-h2 text-gw-green-dark">{{ t('sow.setup.question') }}</p>
            <p class="text-small text-gw-muted mt-1 mb-3">{{ t('sow.setup.hint') }}</p>
            <ng-container *ngTemplateOutlet="setupChoices" />
            <button type="button" class="btn-text mt-2" (click)="chooseSetup('unheated')">{{ t('sow.setup.skip') }}</button>
          </div>
        }

        <ng-template #setupChoices>
          <div class="flex flex-col gap-2">
            @for (s of setups; track s) {
              <button type="button" (click)="chooseSetup(s)" [attr.aria-pressed]="sowing.settings()?.growingSetup === s"
                      class="min-h-11 px-4 py-2 rounded-xl border text-left text-body transition-colors"
                      [class.border-gw-green-dark]="sowing.settings()?.growingSetup === s" [class.bg-gw-green-light]="sowing.settings()?.growingSetup === s"
                      [class.border-gw-border-strong]="sowing.settings()?.growingSetup !== s">
                {{ t('sow.setup.' + s) }}
              </button>
            }
          </div>
        </ng-template>

        @for (section of sections(); track section.key) {
          @if (section.rows.length) {
            <section class="mb-5" [attr.aria-labelledby]="'sow-' + section.key" [attr.data-testid]="'sow-section-' + section.key">
              <h2 [id]="'sow-' + section.key" class="font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t(section.title) }}</h2>
              <ul class="bg-white shadow-gw-sm rounded-2xl divide-y divide-gw-border overflow-hidden">
                @for (r of section.rows; track r.key) {
                  <li class="flex items-center gap-3 pl-4 pr-3 py-3 min-h-16" [attr.data-testid]="'sow-row-' + r.crop + '-' + r.step">
                    <span class="w-10 h-10 rounded-full flex items-center justify-center text-title leading-none shrink-0" [class]="r.bg" aria-hidden="true">{{ r.emoji }}</span>
                    <div class="flex-1 min-w-0">
                      <div class="text-body font-medium text-gw-text truncate">{{ r.name }}</div>
                      <div class="text-small text-gw-muted truncate">{{ r.stepLabel }} · {{ r.when }}</div>
                      @if (r.progress !== null) {
                        <div class="mt-1.5 h-1.5 bg-gw-surface-muted rounded-full overflow-hidden max-w-40" aria-hidden="true">
                          <div class="h-full bg-gw-green rounded-full" [style.width.%]="r.progress * 100"></div>
                        </div>
                      }
                    </div>
                    @if (r.open) {
                      <a [routerLink]="['/plants/new']" [queryParams]="{ crop: r.crop, from: r.step === 'plantOut' ? 'seedling' : 'seed' }"
                         class="btn-primary px-3 shrink-0" (click)="usage.track(r.step === 'plantOut' ? 'sow.plantTap' : 'sow.sowTap')" [attr.aria-label]="t(r.step === 'plantOut' ? 'sow.plantFor' : 'sow.sowFor', { crop: r.name })">
                        {{ t(r.step === 'plantOut' ? 'sow.plantButton' : 'sow.sowButton') }}
                      </a>
                    }
                  </li>
                }
              </ul>
            </section>
          }
        }

        @if (nextLine(); as next) {
          <p class="mb-5 bg-white shadow-gw-sm rounded-2xl p-4 text-body text-gw-text" data-testid="sow-next">{{ next }}</p>
        }

        <!-- Year view -->
        <section class="mb-5" aria-labelledby="sow-year">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h2 id="sow-year" class="font-caption font-semibold text-gw-muted uppercase tracking-widest">{{ t('sow.year') }}</h2>
            @if (myCrops().size) {
              <div class="flex gap-1" role="group" [attr.aria-label]="t('sow.year')">
                <button type="button" class="min-h-11 px-3 rounded-xl text-small" [attr.aria-pressed]="onlyMine()" [class.bg-gw-green-light]="onlyMine()" (click)="onlyMine.set(true)">{{ t('sow.yourCrops') }}</button>
                <button type="button" class="min-h-11 px-3 rounded-xl text-small" [attr.aria-pressed]="!onlyMine()" [class.bg-gw-green-light]="!onlyMine()" (click)="onlyMine.set(false)">{{ t('sow.allCrops') }}</button>
              </div>
            }
          </div>
          <div class="bg-white shadow-gw-sm rounded-2xl p-3">
            <div class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 text-caption text-gw-muted mb-1" aria-hidden="true">
              <span></span>
              <div class="grid grid-cols-12">@for (m of months(); track $index) { <span class="text-center">{{ m }}</span> }</div>
            </div>
            @for (row of yearRows(); track row.crop) {
              <details class="group border-t border-gw-border first-of-type:border-t-0" (toggle)="$any($event.target).open && usage.track('sow.yearCrop')">
                <summary class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 items-center min-h-11 cursor-pointer list-none">
                  <span class="text-small text-gw-text truncate"><span aria-hidden="true">{{ row.emoji }}</span> {{ row.name }}</span>
                  <span class="relative h-4 rounded bg-gw-surface-muted" aria-hidden="true">
                    @for (s of row.segments; track $index) {
                      <span class="absolute top-0 bottom-0 rounded" [class]="segClass[s.kind]" [style.left.%]="s.from * 100" [style.width.%]="(s.to - s.from) * 100"></span>
                    }
                    <span class="absolute -top-1 -bottom-1 w-0.5 bg-gw-red-dark" [style.left.%]="todayPos() * 100"></span>
                  </span>
                </summary>
                <div class="pb-3 pl-1 text-small text-gw-text flex flex-col gap-1">
                  @for (w of row.windows; track w.step) {
                    <p>{{ stepLabel(w.step) }}: {{ date(w.start) }} – {{ date(w.end) }}</p>
                  }
                  <p class="text-gw-muted">{{ t('sow.tip.' + row.crop) }}</p>
                </div>
              </details>
            }
            <div class="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-caption text-gw-muted">
              @for (k of legend; track k) { <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm" [class]="segClass[k]"></span>{{ t('sow.legend.' + k) }}</span> }
              <span class="inline-flex items-center gap-1.5"><span class="w-0.5 h-3 bg-gw-red-dark"></span>{{ t('sow.today') }}</span>
            </div>
          </div>
          <p class="mt-2 text-caption text-gw-muted">{{ t('sow.guidance') }}</p>
        </section>
      }
    </div>
  `,
})
export class SowPlantComponent {
  readonly sowing = inject(SowingService);
  readonly usage = inject(UsageService);
  private plantService = inject(PlantService);
  private transloco = inject(TranslocoService);

  readonly setups: GrowingSetup[] = ['unheated', 'heated', 'outdoor'];
  readonly legend: (SowStep | 'harvest')[] = ['indoors', 'direct', 'plantOut', 'harvest'];
  readonly segClass: Record<SowStep | 'harvest', string> = {
    indoors: 'bg-gw-green-dark', direct: 'bg-gw-green', plantOut: 'bg-gw-amber', harvest: 'bg-gw-red-light',
  };
  editing = signal(false);
  onlyMine = signal(true);
  private today = dayjs();

  constructor() {
    void this.sowing.load(true);
  }

  private lastFrost = computed(() => this.sowing.settings()?.lastFrost ?? '05-10');
  askSetup = computed(() => !!this.sowing.settings() && this.sowing.settings()!.growingSetup === null);
  /** Crops the grower has or had. */
  myCrops = computed(() => new Set<PlantType>([...this.plantService.plants(), ...this.plantService.archivedPlants()].map(p => p.type)));

  lastFrostLabel = computed(() => this.date(lastFrostIn(this.today.year(), this.lastFrost())));
  frostInputValue = computed(() => `${this.today.year()}-${this.lastFrost()}`);

  private overview = computed(() => sowingOverview(this.lastFrost(), this.sowing.setup(), this.today, this.myCrops()));

  sections = computed(() => {
    const o = this.overview();
    return [
      { key: 'now', title: 'sow.sowNow', rows: o.sowNow.map(w => this.row(w)) },
      { key: 'soon', title: 'sow.soon', rows: o.sowSoon.map(w => this.row(w)) },
      { key: 'plant', title: 'sow.plantOut', rows: o.plantOut.map(w => this.row(w)) },
    ];
  });

  nextLine = computed(() => {
    const n = this.overview().next;
    return n ? this.transloco.translate('sow.next', { crop: this.name(n.crop), step: this.stepLabel(n.step).toLocaleLowerCase(), date: this.date(n.start) }) : '';
  });

  months = computed(() => Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(this.locale(), { month: 'narrow' }).format(new Date(2027, i, 1))));
  todayPos = computed(() => this.today.diff(this.today.startOf('year'), 'day') / (this.today.endOf('year').diff(this.today.startOf('year'), 'day') + 1));

  yearRows = computed(() => {
    const mine = this.myCrops();
    const crops = this.onlyMine() && mine.size ? SOWING_CROPS.filter(c => mine.has(c)) : SOWING_CROPS;
    const year = this.today.year();
    return crops.map(crop => ({
      crop,
      name: this.name(crop),
      emoji: PLANT_TYPE_STYLE[crop]?.emoji ?? '🌱',
      segments: yearSegments(crop, this.lastFrost(), this.sowing.setup(), year),
      windows: cropWindows(crop, this.lastFrost(), this.sowing.setup(), year),
    }));
  });

  chooseSetup(s: GrowingSetup) {
    this.usage.track('sow.setupChange');
    void this.sowing.setGrowingSetup(s);
  }

  saveFrost(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const mmdd = value.slice(5);
    if (mmdd > '06-30') return;
    this.usage.track('sow.frostChange');
    void this.sowing.setLastFrost(mmdd);
  }

  stepLabel(step: SowStep): string {
    const greenhouse = this.sowing.setup() !== 'outdoor';
    const key = step === 'indoors' ? 'indoors' : step === 'direct' ? (greenhouse ? 'directGreenhouse' : 'directOutdoor') : (greenhouse ? 'plantOutGreenhouse' : 'plantOutOutdoor');
    return this.transloco.translate('sow.step.' + key);
  }

  date(d: dayjs.Dayjs): string {
    return formatPlantedDate(d.toDate(), this.transloco.getActiveLang(), this.today);
  }

  private locale() { return intlLocale(this.transloco.getActiveLang()); }
  private name(crop: PlantType) { return this.plantService.getTypeLabel(crop); }

  private row(w: SowWindow) {
    const open = !w.start.isAfter(this.today, 'day');
    const left = weeksLeft(w, this.today);
    const when = open
      ? (left === 0 ? this.transloco.translate('sow.endsThisWeek') : this.transloco.translate(pluralKey('sow.endsInWeeks', left), { n: left }))
      : this.transloco.translate('sow.from', { date: this.date(w.start) });
    const style = PLANT_TYPE_STYLE[w.crop];
    return {
      key: `${w.crop}-${w.step}-${w.start.valueOf()}`,
      crop: w.crop,
      step: w.step,
      name: this.name(w.crop),
      emoji: style?.emoji ?? '🌱',
      bg: style?.bg ?? 'bg-gw-green-light',
      stepLabel: this.stepLabel(w.step),
      when,
      open,
      progress: open ? windowProgress(w, this.today) : null,
    };
  }
}
