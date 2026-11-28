import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { IconButtonComponent } from '../../shared/components/icon-button/icon-button.component';
import { StarRatingComponent } from './star-rating.component';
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
  imports: [DialogComponent, FormsModule, TranslocoDirective, StarRatingComponent, FieldComponent, InputDirective, IconButtonComponent],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet" [returnFocus]="returnFocus()"
                  [title]="plant() ? t(mode() === 'rate' ? 'harvest.rateTitle' : 'harvest.title', { name: plant()!.name }) : ''"
                  [subtitle]="t(mode() === 'rate' ? 'harvest.subtitle' : 'harvest.subtitleOptional')"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-5">
            <div>
              <span id="harvest-taste-label" class="block text-small font-medium text-gw-text mb-2">{{ t('harvest.taste') }}</span>
              <app-star-rating labelledBy="harvest-taste-label" scaleKey="harvest.tasteScale" [(value)]="taste" />
              @if (taste()) { <p class="text-caption text-gw-muted mt-1">{{ t('harvest.tasteScale.' + taste()) }}</p> }
            </div>

            <div>
              <span id="harvest-yield-label" class="block text-small font-medium text-gw-text mb-2">{{ t('harvest.fertility') }}</span>
              <app-star-rating labelledBy="harvest-yield-label" scaleKey="harvest.fertilityScale" [(value)]="fertility" />
              @if (fertility()) { <p class="text-caption text-gw-muted mt-1">{{ t('harvest.fertilityScale.' + fertility()) }}</p> }
            </div>

            <div role="group" aria-labelledby="harvest-rec-label">
              <span id="harvest-rec-label" class="block text-small font-medium text-gw-text mb-2">{{ t('harvest.recommendation') }}</span>
              <div class="grid grid-cols-3 gap-2">
                @for (r of recs; track r) {
                  <button type="button" (click)="toggleRecommendation(r)" [attr.aria-pressed]="recommendation() === r"
                          class="min-h-11 rounded-full border text-small font-medium transition-colors"
                          [class.border-gw-green-dark]="recommendation() === r"
                          [class.bg-gw-green-light]="recommendation() === r"
                          [class.text-gw-green-dark]="recommendation() === r"
                          [class.border-gw-border-strong]="recommendation() !== r"
                          [class.text-gw-text]="recommendation() !== r">
                    {{ t('harvest.rec.' + r) }}
                  </button>
                }
              </div>
            </div>

            <app-field label="harvest.notes">
              <textarea gwInput id="harvest-notes" [ngModel]="notes()" (ngModelChange)="notes.set($event)"
                        rows="3" [placeholder]="t('harvest.notesPlaceholder')" class="resize-none"></textarea>
            </app-field>

            @if (mode() === 'archive') {
              <button type="button" (click)="archiveWithoutRating()" [disabled]="saving()"
                      class="btn-text self-start">
                {{ t('harvest.archiveWithoutRating') }}
              </button>
            }
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" [disabled]="saving()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <app-icon-button label="share.share" class="rounded-xl border border-gw-border-strong" [disabled]="!canShare()" (click)="shareSummary()">📤</app-icon-button>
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

  /** Tapping the selected recommendation again clears it (ratings are optional; stars clear themselves). */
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
