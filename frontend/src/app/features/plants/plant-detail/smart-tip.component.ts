import { Component, OnInit, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Plant } from '../../../core/services/plant.service';
import { PlantActionService, SmartTip } from '../../../core/services/plant-action.service';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';

/** AI smart tip for one planting (the page renders it for superusers only). */
@Component({
  selector: 'app-plant-smart-tip',
  imports: [TranslocoDirective, IconButtonComponent],
  template: `
    <ng-container *transloco="let t">
      @if (smartTip() || smartTipLoading()) {
        <div class="mb-4">
          <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('plantDetail.recommendations') }}</div>

          <div class="bg-white shadow-gw-sm rounded-2xl p-3 flex flex-col gap-3">
            <div class="border-l-2 border-gw-green pl-3 py-1 bg-gw-green-light/40 rounded-r-xl">
              <div class="flex items-center justify-between">
                <div class="text-small font-medium text-gw-green-dark flex items-center gap-1.5">
                  <span>✨</span>
                  <span>{{ t('plantDetail.smartTip.title', { name: plant().name }) }}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-caption font-semibold tracking-wide px-1.5 py-0.5 rounded-md bg-gw-green text-white">{{ t('plantDetail.smartTip.beta') }}</span>
                  <app-icon-button icon="refresh" label="plantDetail.smartTip.refresh" class="-my-2 -mr-2"
                                   [disabled]="smartTipLoading()" (click)="refreshSmartTip()" />
                </div>
              </div>
              @if (smartTip(); as tip) {
                @if (tip.cycle) {
                  <div class="text-caption text-gw-green-dark/50 mt-0.5">
                    {{ tip.cycle === 'morning' ? t('home.morningBrief') : t('home.eveningBrief') }}
                  </div>
                }
              }
              <div class="text-caption text-gw-green-dark/80 mt-1 leading-relaxed italic">
                @if (smartTipLoading()) {
                  {{ t('plantDetail.smartTip.loading') }}
                } @else if (smartTip(); as tip) {
                  {{ tip.text }}
                } @else {
                  {{ t('plantDetail.smartTip.error') }}
                }
              </div>
            </div>
          </div>
        </div>
      }
    </ng-container>
  `,
})
export class PlantSmartTipComponent implements OnInit {
  private actions = inject(PlantActionService);

  readonly plant = input.required<Plant>();
  readonly smartTip = signal<SmartTip | null>(null);
  readonly smartTipLoading = signal(false);

  ngOnInit() {
    this.actions.getSmartTip(this.plant().id).subscribe({
      next: tip => this.smartTip.set(tip),
      error: err => console.error('Failed to load smart tip:', err),
    });
  }

  refreshSmartTip() {
    const id = this.plant().id;
    this.smartTipLoading.set(true);
    this.actions.regenerateBriefing().subscribe({
      next: () => {
        // Fetch the refreshed per-plant tip
        this.actions.getSmartTip(id).subscribe({
          next: tip => { this.smartTip.set(tip); this.smartTipLoading.set(false); },
          error: () => this.smartTipLoading.set(false),
        });
      },
      error: () => this.smartTipLoading.set(false),
    });
  }
}
