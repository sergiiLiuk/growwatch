import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PlantProblem, SYMPTOMS, Symptom, rankProblems, searchProblems } from '../../../core/constants/plant-problems';
import { PlantIssue, PlantIssueService } from '../../../core/services/plant-issue.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { UsageService } from '../../../core/services/usage.service';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { InputDirective } from '../../../shared/components/field/input.directive';

type Step = 'pick' | 'detail' | 'other';

/**
 * "What's wrong?": tick what you see (or search the name), pick the likely problem, read what it
 * looks like and what to do, and log it as an open problem on the plant. Advice is non-chemical.
 */
@Component({
  selector: 'app-problem-sheet',
  imports: [DialogComponent, FormsModule, TranslocoDirective, InputDirective],
  template: `
    <ng-container *transloco="let t">
      <app-dialog [open]="open()" variant="sheet" [title]="t('problems.title')" [returnFocus]="returnFocus()" (closed)="close()">
        @switch (step()) {
          @case ('pick') {
            <p class="text-small text-gw-muted mb-3">{{ t('problems.pickHint') }}</p>
            <input gwInput type="search" [attr.aria-label]="t('problems.search')" [placeholder]="t('problems.search')"
                   [ngModel]="query()" (ngModelChange)="query.set($event)" data-testid="problem-search" autocomplete="off" />
            <div class="flex flex-wrap gap-2 mt-3" role="group" [attr.aria-label]="t('problems.pickHint')">
              @for (s of symptoms; track s) {
                <button type="button" (click)="toggle(s)" [attr.aria-pressed]="ticked().has(s)" [attr.data-testid]="'symptom-' + s"
                        class="min-h-11 px-3 rounded-xl border text-small transition-colors"
                        [class.border-gw-green-dark]="ticked().has(s)" [class.bg-gw-green-light]="ticked().has(s)" [class.text-gw-green-dark]="ticked().has(s)"
                        [class.border-gw-border]="!ticked().has(s)" [class.text-gw-text]="!ticked().has(s)">{{ t('problems.symptom.' + s) }}</button>
              }
            </div>

            @if (candidates().length > 0) {
              <h3 class="text-caption text-gw-muted mt-4 mb-2 font-medium uppercase tracking-wide">{{ t('problems.likely') }}</h3>
              <ul class="shadow-gw-sm rounded-xl divide-y divide-gw-border" data-testid="problem-candidates">
                @for (p of candidates(); track p.key) {
                  <li>
                    <button type="button" (click)="choose(p)" [attr.data-testid]="'problem-' + p.key"
                            class="w-full min-h-11 px-3 py-2.5 flex items-center gap-3 text-left hover:bg-gw-surface-muted transition-colors">
                      <span class="text-title leading-none" aria-hidden="true">{{ p.emoji }}</span>
                      <span class="flex-1 text-body text-gw-text">{{ t('problems.item.' + p.key + '.name') }}</span>
                    </button>
                  </li>
                }
              </ul>
            } @else if (ticked().size > 0 || query().trim()) {
              <p class="text-small text-gw-muted mt-4" data-testid="problem-no-match">{{ t('problems.noMatch') }}</p>
            }
            <button type="button" (click)="step.set('other')" class="btn-text mt-3 px-0 justify-start" data-testid="problem-other">{{ t('problems.somethingElse') }}</button>
          }
          @case ('detail') {
            @if (selected(); as p) {
              <div data-testid="problem-detail">
                <h3 class="text-title font-semibold text-gw-text flex items-center gap-2"><span aria-hidden="true">{{ p.emoji }}</span> {{ t('problems.item.' + p.key + '.name') }}</h3>
                <h4 class="text-caption text-gw-muted mt-4 mb-1 font-medium uppercase tracking-wide">{{ t('problems.looksLike') }}</h4>
                <p class="text-body text-gw-text">{{ t('problems.item.' + p.key + '.looks') }}</p>
                <h4 class="text-caption text-gw-muted mt-4 mb-1 font-medium uppercase tracking-wide">{{ t('problems.whatToDo') }}</h4>
                <ol class="list-decimal pl-5 flex flex-col gap-1.5 text-body text-gw-text">
                  @for (n of stepNumbers(p); track n) { <li>{{ t('problems.item.' + p.key + '.do' + n) }}</li> }
                </ol>
                <p class="text-caption text-gw-muted mt-4">{{ t('problems.disclaimer') }}</p>
              </div>
            }
          }
          @case ('other') {
            <label for="problem-custom" class="block text-small font-medium text-gw-text mb-1.5">{{ t('problems.otherTitle') }}</label>
            <input gwInput id="problem-custom" type="text" maxlength="60" [placeholder]="t('problems.otherPlaceholder')"
                   [ngModel]="customName()" (ngModelChange)="customName.set($event)" data-testid="problem-custom" autocomplete="off" />
          }
        }

        @if (step() !== 'pick') {
          <div dialog-actions class="gw-actions">
            <button type="button" (click)="save()" [disabled]="saving() || (step() === 'other' && !customName().trim())" class="btn-primary" data-testid="problem-save">
              {{ step() === 'detail' ? t('problems.thisLooksRight') : t('problems.save') }}
            </button>
            <button type="button" (click)="step.set('pick')" [disabled]="saving()" class="btn-secondary">{{ t('problems.back') }}</button>
          </div>
        }
      </app-dialog>
    </ng-container>
  `,
})
export class ProblemSheetComponent {
  private issues = inject(PlantIssueService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  private usage = inject(UsageService);

  open = input(false);
  plantId = input.required<string>();
  returnFocus = input<HTMLElement | null>(null);
  reported = output<PlantIssue>();
  cancelled = output<void>();

  readonly symptoms = SYMPTOMS;
  step = signal<Step>('pick');
  ticked = signal<ReadonlySet<Symptom>>(new Set());
  query = signal('');
  customName = signal('');
  selected = signal<PlantProblem | null>(null);
  saving = signal(false);

  /** Typed name wins; otherwise the ticked symptoms, best match first. */
  candidates = computed(() => {
    this.transloco.getActiveLang();
    const q = this.query().trim();
    if (q) return searchProblems(q, key => this.transloco.translate(`problems.item.${key}.name`));
    return rankProblems([...this.ticked()]);
  });

  toggle(s: Symptom) {
    this.ticked.update(set => { const next = new Set(set); if (next.has(s)) next.delete(s); else next.add(s); return next; });
  }

  choose(p: PlantProblem) {
    this.selected.set(p);
    this.step.set('detail');
  }

  stepNumbers(p: PlantProblem): number[] {
    return Array.from({ length: p.steps }, (_, i) => i + 1);
  }

  async save() {
    if (this.saving()) return;
    const p = this.selected();
    const other = this.step() === 'other';
    if (!other && !p) return;
    this.saving.set(true);
    try {
      const issue = await this.issues.report(this.plantId(), other ? 'other' : p!.key, [...this.ticked()], other ? this.customName().trim() : undefined);
      this.usage.track('problem.reported');
      this.toast.success('problems.logged');
      this.reset();
      this.reported.emit(issue);
    } catch (err) {
      console.error('Failed to log the problem:', err);
      this.toast.error('problems.saveFailed', undefined, reportFor('reportProblem', err));
    } finally {
      this.saving.set(false);
    }
  }

  close() {
    if (this.saving()) return;
    this.reset();
    this.cancelled.emit();
  }

  private reset() {
    this.step.set('pick');
    this.ticked.set(new Set());
    this.query.set('');
    this.customName.set('');
    this.selected.set(null);
  }
}
