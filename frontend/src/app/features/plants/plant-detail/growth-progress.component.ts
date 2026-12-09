import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import dayjs, { Dayjs } from 'dayjs';
import { Plant, PlantService } from '../../../core/services/plant.service';
import { ToastService } from '../../../core/services/toast.service';
import { errorKey } from '../../../core/utils/error-key';
import { GrowthView, growthView } from '../../../core/utils/growth';
import { SOWING } from '../../../core/utils/sowing';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../../shared/components/field/field.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { IconComponent } from '../../../shared/components/atoms/icon.component';
import { PlantPageStore } from './plant-page.store';

/** Today as the value of a date input. */
const todayValue = () => dayjs().format('YYYY-MM-DD');
const asValue = (d: Date | null | undefined) => (d ? dayjs(d).format('YYYY-MM-DD') : '');

/**
 * "Growth": where the planting is between planting and its first harvest. A bar with the
 * harvest window, one line on what to do now, "Why this date?" (the estimate explained), and
 * at most one question ("Have they sprouted?", "Planted out yet?") whose answer sharpens it.
 * "Growth details" edits the milestones and the seed packet's days to harvest.
 */
@Component({
  selector: 'app-growth-progress',
  imports: [TranslocoDirective, FormsModule, DialogComponent, FieldComponent, InputDirective, IconComponent],
  template: `
    <section class="mb-4" aria-labelledby="growth-heading" data-testid="growth" *transloco="let t">
      <h2 id="growth-heading" class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('growth.title') }}</h2>
      @let g = view();
      <div class="bg-white shadow-gw-sm rounded-2xl p-4">
        <div class="flex items-baseline gap-2">
          <p class="flex-1 min-w-0 text-body font-semibold" [class]="stageColour()" data-testid="growth-stage">
            {{ g.stage === 'notStarted' ? t('growth.stage.notStarted', { date: fmt(startDate()) }) : t('growth.stage.' + g.stage) }}
          </p>
          @if (g.day >= 1) {
            <span class="shrink-0 text-small text-gw-muted">{{ t('growth.day', { n: g.day }) }}</span>
          }
        </div>

        @if (g.window && g.day >= 1) {
          <div class="relative mt-3 h-2.5 rounded-full bg-gw-surface-muted overflow-hidden" role="progressbar"
               aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="pct(g.progress)"
               [attr.aria-valuetext]="t('growth.barText', { day: g.day, from: fmt(g.window.from), to: fmt(g.window.to) })">
            <div class="absolute inset-y-0 right-0 bg-gw-amber-light" [style.left.%]="pct(g.windowStart)" aria-hidden="true"></div>
            <div class="absolute inset-y-0 left-0 rounded-full bg-gw-green" [style.width.%]="pct(g.progress)" aria-hidden="true"></div>
          </div>
          <div class="mt-1.5 flex justify-between gap-3 text-caption text-gw-muted">
            <span>{{ t(startKey(), { date: fmt(startDate()) }) }}</span>
            <span class="text-right" data-testid="growth-window">
              {{ g.stage === 'harvesting' ? t('growth.firstHarvestOn', { date: fmt(firstHarvest()) }) : t('growth.window', { from: fmt(g.window.from), to: fmt(g.window.to) }) }}
            </span>
          </div>
        }

        <p class="mt-3 text-small text-gw-text leading-relaxed" data-testid="growth-hint">{{ hint(t) }}</p>

        @if (g.ask && g.day >= 1) {
          <div class="mt-3 pt-3 border-t border-gw-border" data-testid="growth-ask">
            <p class="text-small font-medium text-gw-text">{{ t('growth.ask.' + g.ask) }}</p>
            <div class="mt-2 flex items-center gap-2">
              <button type="button" class="btn-secondary flex-1" [disabled]="saving()" (click)="markToday(g.ask)" data-testid="growth-ask-today">
                {{ t('growth.ask.yesToday') }}
              </button>
              <button type="button" class="btn-secondary flex-1" (click)="openDetails()">{{ t('growth.ask.otherDate') }}</button>
            </div>
          </div>
        }

        @let canExplain = !!g.window && g.day >= 1;
        <div class="mt-2 -mx-2 flex flex-wrap items-center justify-between gap-x-2" [class.-mb-2]="!explainOpen() || !canExplain">
          @if (canExplain) {
            <button type="button" class="btn-text" aria-controls="growth-explain" [attr.aria-expanded]="explainOpen()"
                    (click)="explainOpen.set(!explainOpen())" data-testid="growth-why">
              {{ t('growth.why') }}
              <app-icon name="chevron-down" class="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none"
                        [class.rotate-180]="explainOpen()" />
            </button>
          }
          <button type="button" class="btn-text ml-auto" (click)="openDetails()" data-testid="growth-details">
            {{ g.window ? t('growth.details') : t('growth.addDays') }}
          </button>
        </div>

        @if (canExplain) {
          <!-- Folds open in place, right under its toggle; the grid-rows trick animates the height. -->
          <div id="growth-explain" class="grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
               [class]="explainOpen() ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'" [attr.aria-hidden]="!explainOpen()" [attr.inert]="explainOpen() ? null : ''">
            <div class="overflow-hidden">
              <div class="mt-1 mb-1 border-l-2 border-gw-amber pl-3 text-small text-gw-text leading-relaxed" data-testid="growth-explain">
                  <p>{{ explain(t) }}</p>
                  <p class="mt-1.5 text-caption text-gw-muted">
                    {{ t('growth.explain.estimate') }}@if (fromSeed()) { {{ t('growth.explain.sharpen') }}}
                  </p>
              </div>
            </div>
          </div>
        }
      </div>

      <app-dialog [open]="detailsOpen()" variant="sheet" [title]="t('growth.details')" (closed)="detailsOpen.set(false)">
        <div class="flex flex-col gap-4">
          @if (fromSeed()) {
            <app-field label="growth.field.sprouted">
              <input gwInput id="growth-sprouted" type="date" [max]="today" [(ngModel)]="sprouted" />
            </app-field>
            <app-field label="growth.field.plantedOut" hint="growth.field.plantedOutHint">
              <input gwInput id="growth-planted-out" type="date" [max]="today" [(ngModel)]="plantedOut" />
            </app-field>
          }
          <app-field label="growth.field.days" hint="growth.field.daysHint" [error]="daysInvalid() ? 'plant.invalidDaysToHarvest' : null">
            <input gwInput id="growth-days" type="text" inputmode="numeric" autocomplete="off" maxlength="3"
                   [placeholder]="daysPlaceholder()" [ngModel]="days()" (ngModelChange)="days.set($event ?? '')" />
          </app-field>
        </div>
        <div dialog-actions class="gw-actions">
          <button type="button" class="btn-primary" [disabled]="daysInvalid() || saving()" (click)="saveDetails()">{{ t('common.save') }}</button>
          <button type="button" class="btn-secondary" (click)="detailsOpen.set(false)">{{ t('common.cancel') }}</button>
        </div>
      </app-dialog>
    </section>
  `,
})
export class GrowthProgressComponent {
  readonly plant = input.required<Plant>();

  private store = inject(PlantPageStore);
  private plants = inject(PlantService);
  private toast = inject(ToastService);

  readonly explainOpen = signal(false);
  readonly detailsOpen = signal(false);
  readonly saving = signal(false);
  protected readonly today = todayValue();
  protected sprouted = '';
  protected plantedOut = '';
  readonly days = signal('');

  /** The earliest harvest in the loaded log; harvest totals cover older ones beyond it. */
  readonly firstHarvest = computed<Date | null>(() => {
    const dates = this.store.actions().filter(a => a.type === 'harvest').map(a => a.createdAt.getTime());
    if (dates.length) return new Date(Math.min(...dates));
    return this.plant().harvestTotals?.length ? new Date() : null;
  });

  readonly view = computed<GrowthView>(() => {
    const p = this.plant();
    return growthView({
      type: p.type, startedFrom: p.startedFrom, plantedDate: p.plantedDate,
      sproutedDate: p.sproutedDate ?? null, plantedOutDate: p.plantedOutDate ?? null,
      daysToHarvest: p.daysToHarvest ?? null, firstHarvest: this.firstHarvest(),
    });
  });

  readonly fromSeed = computed(() => this.plant().startedFrom === 'seed');
  readonly startDate = computed(() => dayjs(this.plant().plantedDate));
  readonly startKey = computed(() => (this.fromSeed() ? 'growth.start.sown' : 'growth.start.planted'));

  readonly stageColour = computed(() => {
    switch (this.view().stage) {
      case 'ready': case 'harvesting': return 'text-gw-green-dark';
      case 'soon': return 'text-gw-amber-dark';
      default: return 'text-gw-text';
    }
  });

  readonly daysInvalid = computed(() => {
    const v = this.days().trim();
    if (!v) return false;
    const n = Number(v);
    return !/^\d+$/.test(v) || n < 1 || n > 365;
  });

  /** The crop's usual range as a hint for the packet field, e.g. "70–110". */
  readonly daysPlaceholder = computed(() => {
    const r = SOWING[this.plant().type]?.harvestDays;
    return r ? `${r[0]}–${r[1]}` : '';
  });

  fmt(d: Dayjs | Date | null): string {
    return d ? dayjs(d).format('D MMM') : '';
  }

  pct(n: number): number {
    return Math.round(n * 100);
  }

  hint(t: (k: string, p?: object) => string): string {
    const g = this.view();
    if (g.stage === 'notStarted') return t('growth.hint.notStarted');
    if (g.stage === 'harvesting') return t('growth.hint.harvesting');
    if (!g.window) return t('growth.hint.noData');
    switch (g.stage) {
      case 'sprouting': return t('growth.hint.sprouting');
      case 'soon': return t('growth.hint.soon', { date: this.fmt(g.window.from) });
      case 'ready': return t('growth.hint.ready');
      case 'late': return t('growth.hint.late');
      default: return t('growth.hint.growing', { date: this.fmt(g.window.from) });
    }
  }

  explain(t: (k: string, p?: object) => string): string {
    const g = this.view();
    if (!g.harvestDays) return '';
    const from = t('growth.from.' + g.anchor, {
      date: this.fmt(g.anchorDate),
      weeks: Math.round(g.anchorDate.diff(this.startDate(), 'day') / 7),
    });
    return g.source === 'packet'
      ? t('growth.explain.packet', { n: g.harvestDays[0], from })
      : t('growth.explain.crop', { crop: this.plants.pluralLabel(this.plant().type, this.plant().cropName), min: g.harvestDays[0], max: g.harvestDays[1], from });
  }

  openDetails(): void {
    const p = this.plant();
    this.sprouted = asValue(p.sproutedDate);
    this.plantedOut = asValue(p.plantedOutDate);
    this.days.set(p.daysToHarvest ? String(p.daysToHarvest) : '');
    this.detailsOpen.set(true);
  }

  markToday(which: 'sprouted' | 'plantedOut'): void {
    const p = this.plant();
    this.save({
      sproutedDate: which === 'sprouted' ? todayValue() : asValue(p.sproutedDate) || null,
      plantedOutDate: which === 'plantedOut' ? todayValue() : asValue(p.plantedOutDate) || null,
      daysToHarvest: p.daysToHarvest ?? null,
    }, which === 'sprouted' ? 'growth.markedSprouted' : 'growth.markedPlantedOut');
  }

  saveDetails(): void {
    if (this.daysInvalid()) return;
    const d = this.days().trim();
    this.save({
      sproutedDate: this.sprouted || null,
      plantedOutDate: this.plantedOut || null,
      daysToHarvest: d ? Number(d) : null,
    }, 'common.saved', () => this.detailsOpen.set(false));
  }

  private save(growth: { sproutedDate: string | null; plantedOutDate: string | null; daysToHarvest: number | null }, doneKey: string, done?: () => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.plants.setGrowth(this.plant().id, growth).subscribe({
      next: () => { this.saving.set(false); done?.(); this.toast.success(doneKey); },
      error: err => { this.saving.set(false); this.toast.error(errorKey(err, 'common.saveFailed')); },
    });
  }
}
