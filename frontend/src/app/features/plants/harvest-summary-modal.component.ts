import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { Component, input, output, signal, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Plant, HarvestRecommendation } from '../../core/services/plant.service';
import { ShareService } from '../../core/services/share.service';

type Rec = HarvestRecommendation;

@Component({
  selector: 'app-harvest-summary-modal',
  imports: [DialogComponent, FormsModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="!!plant()" variant="sheet"
                  [title]="plant() ? t('harvest.title', { name: plant()!.name }) : ''"
                  [subtitle]="t('harvest.subtitle')"
                  (closed)="cancel()">
        @if (plant()) {
          <div class="flex flex-col gap-5">
            <!-- Taste -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.taste') }}</label>
              <div class="flex items-center gap-2">
                @for (n of [1,2,3,4,5]; track n) {
                  <button type="button" (click)="taste.set(n)"
                          class="flex-1 py-2.5 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="taste() === n"
                          [class.bg-gw-green-light]="taste() === n"
                          [class.border-gray-200]="taste() !== n">
                    {{ n <= taste() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (taste()) { <p class="text-[11px] text-gw-muted mt-1">{{ t('harvest.tasteScale.' + taste()) }}</p> }
            </div>

            <!-- Fertility / yield -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.fertility') }}</label>
              <div class="flex items-center gap-2">
                @for (n of [1,2,3,4,5]; track n) {
                  <button type="button" (click)="fertility.set(n)"
                          class="flex-1 py-2.5 rounded-lg border-[0.5px] text-[15px] transition-colors"
                          [class.border-gw-green]="fertility() === n"
                          [class.bg-gw-green-light]="fertility() === n"
                          [class.border-gray-200]="fertility() !== n">
                    {{ n <= fertility() ? '★' : '☆' }}
                  </button>
                }
              </div>
              @if (fertility()) { <p class="text-[11px] text-gw-muted mt-1">{{ t('harvest.fertilityScale.' + fertility()) }}</p> }
            </div>

            <!-- Recommendation -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.recommendation') }}</label>
              <div class="grid grid-cols-3 gap-2">
                @for (r of recs; track r) {
                  <button type="button" (click)="recommendation.set(r)"
                          class="py-2.5 rounded-lg border-[0.5px] text-[12px] font-medium transition-colors"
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

            <!-- Notes -->
            <div>
              <label class="block text-[12px] font-medium text-gray-700 mb-2">{{ t('harvest.notes') }}</label>
              <textarea [ngModel]="notes()" (ngModelChange)="notes.set($event)"
                        rows="3"
                        [placeholder]="t('harvest.notesPlaceholder')"
                        class="w-full shadow-gw-sm rounded-lg px-3 py-2 text-[12px] outline-none focus:border-gw-green transition-colors resize-none"></textarea>
            </div>
          </div>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancel()" class="btn-secondary flex-1">{{ t('common.cancel') }}</button>
          <button type="button" (click)="shareSummary()" [disabled]="!canSubmit()"
                  [title]="t('share.share')" [attr.aria-label]="t('share.share')"
                  class="btn-secondary px-3">📤</button>
          <button type="button" (click)="submit()" [disabled]="!canSubmit() || saving()" class="btn-primary flex-1">
            {{ saving() ? t('harvest.saving') : t('harvest.confirm') }}
          </button>
        </div>
      </app-dialog>
    </ng-container>
  `,
})
export class HarvestSummaryModalComponent {
  plant = input<Plant | null>(null);
  saving = input<boolean>(false);
  confirmed = output<{ taste: number; fertility: number; recommendation: Rec; notes?: string }>();
  cancelled = output<void>();

  taste = signal(0);
  fertility = signal(0);
  recommendation = signal<Rec | null>(null);
  notes = signal('');

  recs: Rec[] = ['yes', 'maybe', 'no'];

  canSubmit = computed(() => this.taste() > 0 && this.fertility() > 0 && this.recommendation() !== null);

  private shareService = inject(ShareService);
  private transloco = inject(TranslocoService);

  async shareSummary() {
    const p = this.plant();
    if (!p || !this.canSubmit()) return;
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

  submit() {
    if (!this.canSubmit()) return;
    this.confirmed.emit({
      taste: this.taste(),
      fertility: this.fertility(),
      recommendation: this.recommendation()!,
      notes: this.notes().trim() || undefined,
    });
  }

  cancel() {
    if (this.saving()) return;
    this.taste.set(0);
    this.fertility.set(0);
    this.recommendation.set(null);
    this.notes.set('');
    this.cancelled.emit();
  }
}
