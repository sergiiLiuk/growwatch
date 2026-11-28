import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { HarvestRecommendation, HarvestSummaryInput, Plant } from '../../core/services/plant.service';
import { ShareService } from '../../core/services/share.service';

type Rec = HarvestRecommendation;

/** 'archive': archive the planting, ratings optional. 'rate': add ratings to an archived planting later. */
export type HarvestMode = 'archive' | 'rate';

/**
 * Taste, yield, "Grow next season?" and notes, all optional. In archive
 * mode the primary button is Archive and a link offers "Archive without
 * rating"; in rate mode the title is "Rate {name}" and Save needs at least
 * one value. The form starts empty every time it opens.
 */
@Component({
  selector: 'app-harvest-summary-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet" [returnFocus]="returnFocus()"
                  [title]="plant() ? t(mode() === 'rate' ? 'harvest.rateTitle' : 'harvest.title', { name: plant()!.name }) : ''"
                  [subtitle]="t(mode() === 'rate' ? 'harvest.subtitle' : 'harvest.subtitleOptional')"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-5">
            <div role="group" aria-labelledby="harvest-taste-label">
              <span id="harvest-taste-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.taste') }}</span>
              <div class="flex items-center gap-2">
                @for (n of scale; track n) {
                  <button type="button" (click)="toggleTaste(n)" [attr.aria-pressed]="taste() === n"
                          [attr.aria-label]="t('harvest.taste') + ' ' + n + '/5, ' + t('harvest.tasteScale.' + n)"
                          class="flex-1 min-h-11 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="taste() === n"
                          [class.bg-gw-green-light]="taste() === n"
                          [class.border-gray-200]="taste() !== n">
                    {{ n <= taste() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (taste()) { <p class="text-[12px] text-gw-muted mt-1">{{ t('harvest.tasteScale.' + taste()) }}</p> }
            </div>

            <div role="group" aria-labelledby="harvest-yield-label">
              <span id="harvest-yield-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.fertility') }}</span>
              <div class="flex items-center gap-2">
                @for (n of scale; track n) {
                  <button type="button" (click)="toggleFertility(n)" [attr.aria-pressed]="fertility() === n"
                          [attr.aria-label]="t('harvest.fertility') + ' ' + n + '/5, ' + t('harvest.fertilityScale.' + n)"
                          class="flex-1 min-h-11 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="fertility() === n"
                          [class.bg-gw-green-light]="fertility() === n"
                          [class.border-gray-200]="fertility() !== n">
                    {{ n <= fertility() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (fertility()) { <p class="text-[12px] text-gw-muted mt-1">{{ t('harvest.fertilityScale.' + fertility()) }}</p> }
            </div>

            <div role="group" aria-labelledby="harvest-rec-label">
              <span id="harvest-rec-label" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.recommendation') }}</span>
              <div class="grid grid-cols-3 gap-2">
                @for (r of recs; track r) {
                  <button type="button" (click)="toggleRecommendation(r)" [attr.aria-pressed]="recommendation() === r"
                          class="min-h-11 rounded-lg border-[0.5px] text-[13px] font-medium transition-colors"
                          [class.border-gw-green]="recommendation() === r"
                          [class.bg-gw-green-light]="recommendation() === r"
                          [class.text-gw-green-dark]="recommendation() === r"
                          [class.border-gray-200]="recommendation() !== r"
                          [class.text-gray-600]="recommendation() !== r">
                    {{ t('harvest.rec.' + r) }}
                  </button>
                }
              </div>
            </div>

            <div>
              <label for="harvest-notes" class="block text-[12px] font-medium text-gw-text mb-2">{{ t('harvest.notes') }}</label>
              <textarea id="harvest-notes" [ngModel]="notes()" (ngModelChange)="notes.set($event)"
                        rows="3" [placeholder]="t('harvest.notesPlaceholder')"
                        class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[13px] outline-none focus:border-gw-green transition-colors resize-none"></textarea>
            </div>

            @if (mode() === 'archive') {
              <button type="button" (click)="archiveWithoutRating()" [disabled]="saving()"
                      class="self-start min-h-11 text-[14px] font-medium text-gw-green-dark underline underline-offset-2 disabled:opacity-40">
                {{ t('harvest.archiveWithoutRating') }}
              </button>
            }
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" [disabled]="saving()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="shareSummary()" [disabled]="!canShare()"
                  [title]="t('share.share')" [attr.aria-label]="t('share.share')"
                  class="btn-secondary px-3">📤</button>
          <button type="button" (click)="submit()" [disabled]="saving() || (mode() === 'rate' && !hasAny())" class="btn-primary flex-1">
            {{ saving() ? t('harvest.saving') : t(mode() === 'rate' ? 'common.save' : 'harvest.archive') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HarvestSummaryModalComponent {
  private shareService = inject(ShareService);
  private transloco = inject(TranslocoService);

  plant = input<Plant | null>(null);
  saving = input<boolean>(false);
  mode = input<HarvestMode>('archive');
  /** Element to focus on close, e.g. the ⋮ button when opened from a menu. */
  returnFocus = input<HTMLElement | null>(null);
  /** The values that were set; null for "Archive without rating" (and for Archive with nothing set). */
  confirmed = output<HarvestSummaryInput | null>();
  cancelled = output<void>();

  taste = signal(0);
  fertility = signal(0);
  recommendation = signal<Rec | null>(null);
  notes = signal('');

  readonly scale = [1, 2, 3, 4, 5];
  readonly recs: Rec[] = ['yes', 'maybe', 'no'];

  readonly hasAny = computed(() =>
    this.taste() > 0 || this.fertility() > 0 || this.recommendation() !== null || this.notes().trim().length > 0);
  /** The share text needs all three ratings. */
  readonly canShare = computed(() => this.taste() > 0 && this.fertility() > 0 && this.recommendation() !== null);

  constructor() {
    // Start empty whenever the dialog opens: after a save, and for another planting.
    let openFor: string | null = null;
    effect(() => {
      const id = this.plant()?.id ?? null;
      if (id && id !== openFor) this.reset();
      openFor = id;
    });
  }

  /** Tapping the selected value again clears it (ratings are optional). */
  toggleTaste(n: number) { this.taste.update(v => (v === n ? 0 : n)); }
  toggleFertility(n: number) { this.fertility.update(v => (v === n ? 0 : n)); }
  toggleRecommendation(r: Rec) { this.recommendation.update(v => (v === r ? null : r)); }

  submit() {
    if (this.saving()) return;
    if (this.mode() === 'rate' && !this.hasAny()) return;
    this.confirmed.emit(this.summary());
  }

  archiveWithoutRating() {
    if (this.saving()) return;
    this.confirmed.emit(null);
  }

  cancel() {
    if (this.saving()) return;
    this.cancelled.emit();
  }

  async shareSummary() {
    const p = this.plant();
    if (!p || !this.canShare()) return;
    const rec = this.recommendation();
    const recLabel = rec ? this.transloco.translate(`harvest.rec.${rec}`) : '';
    const text = this.transloco.translate('share.harvestText', {
      name: p.name,
      taste: this.taste(),
      fertility: this.fertility(),
      rec: recLabel,
    });
    await this.shareService.share({
      title: this.transloco.translate('share.harvestTitle', { name: p.name }),
      text,
    });
  }

  private summary(): HarvestSummaryInput | null {
    const out: HarvestSummaryInput = {};
    if (this.taste() > 0) out.taste = this.taste();
    if (this.fertility() > 0) out.fertility = this.fertility();
    const rec = this.recommendation();
    if (rec) out.recommendation = rec;
    const notes = this.notes().trim();
    if (notes) out.notes = notes;
    return Object.keys(out).length > 0 ? out : null;
  }

  private reset() {
    this.taste.set(0);
    this.fertility.set(0);
    this.recommendation.set(null);
    this.notes.set('');
  }
}
