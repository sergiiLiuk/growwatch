import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PROBLEM_BY_KEY } from '../../../core/constants/plant-problems';
import { PlantIssue, PlantIssueService } from '../../../core/services/plant-issue.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';
import { UsageService } from '../../../core/services/usage.service';
import { issueName } from '../../../core/utils/issues';
import { formatPlantedDate } from '../../../core/utils/planting';
import { pluralKey } from '../../../core/utils/plural';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { PlantPageStore } from './plant-page.store';
import { ProblemSheetComponent } from './problem-sheet.component';

/**
 * Plant page → Problems: a button to report one, the open problems (add a note, mark resolved)
 * and the resolved ones below. Read-only on a finished (archived) planting.
 */
@Component({
  selector: 'app-plant-problems',
  imports: [FormsModule, TranslocoDirective, InputDirective, ProblemSheetComponent],
  template: `
    <section class="mb-4" aria-labelledby="problems-heading" *transloco="let t" data-testid="plant-problems" [hidden]="readOnly() && open().length + resolved().length === 0">
      <div class="flex items-center justify-between gap-2 mb-2 h-4">
        <h2 id="problems-heading" class="text-caption text-gw-muted font-medium uppercase tracking-wide">
          {{ t('problems.sectionTitle') }}
          @if (open().length > 0) { <span class="text-gw-red-dark normal-case tracking-normal" data-testid="problems-open-count">· {{ t(pluralKey('problems.openCount', open().length), { n: open().length }) }}</span> }
        </h2>
        @if (!readOnly()) {
          <button #reportButton type="button" class="btn-text -mr-2" data-testid="problem-report" (click)="openSheet(reportButton)">{{ t('problems.tile') }}</button>
        }
      </div>

      <div class="flex flex-col gap-2">
        @if (open().length + resolved().length === 0) {
          <p class="bg-white shadow-gw-sm rounded-2xl p-4 text-small text-gw-muted leading-relaxed" data-testid="problems-empty">{{ t('problems.empty') }}</p>
        }
        @for (i of open(); track i.id) {
          <article class="bg-white shadow-gw-sm rounded-2xl p-4" [attr.data-testid]="'issue-' + i.id">
            <div class="flex items-center gap-3">
              <span class="text-title leading-none" aria-hidden="true">{{ emoji(i) }}</span>
              <div class="min-w-0">
                <h3 class="text-body font-semibold text-gw-text break-words">{{ name(i, t) }}</h3>
                <p class="text-caption text-gw-muted">{{ t('problems.since', { date: date(i.startedAt) }) }}</p>
              </div>
            </div>
            @if (i.notes.length > 0) {
              <ul class="mt-3 flex flex-col gap-1.5 border-l-2 border-gw-border pl-3">
                @for (n of i.notes; track $index) {
                  <li class="text-small text-gw-text break-words"><span class="text-caption text-gw-muted">{{ date(n.at) }}</span> {{ n.text }}</li>
                }
              </ul>
            }
            @if (!readOnly()) {
              @if (noteFor() === i.id) {
                <form class="mt-3 flex items-center gap-2" (ngSubmit)="saveNote(i)">
                  <input gwInput type="text" maxlength="500" name="note" [attr.aria-label]="t('problems.addNote')" [placeholder]="t('problems.notePlaceholder')"
                         [ngModel]="noteText()" (ngModelChange)="noteText.set($event)" data-testid="issue-note-input" autocomplete="off" />
                  <button type="submit" class="btn-primary shrink-0" [disabled]="!noteText().trim() || busy()">{{ t('problems.save') }}</button>
                </form>
              }
              <div class="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-gw-border pt-2 -mx-1">
                <button type="button" class="btn-text text-gw-green-dark" [disabled]="busy()" (click)="resolve(i)" data-testid="issue-resolve">{{ t('problems.markResolved') }}</button>
                @if (noteFor() !== i.id) {
                  <button type="button" class="btn-text" (click)="startNote(i)" data-testid="issue-add-note">{{ t('problems.addNote') }}</button>
                }
                <button type="button" class="btn-text text-gw-muted ml-auto" [disabled]="busy()" (click)="remove(i)">{{ t('problems.delete') }}</button>
              </div>
            }
          </article>
        }

        @for (i of resolved(); track i.id) {
          <article class="rounded-2xl bg-gw-surface-muted px-4 py-3" [attr.data-testid]="'issue-' + i.id">
            <div class="flex items-center gap-2">
              <div class="flex-1 min-w-0">
                <h3 class="text-small font-medium text-gw-text break-words">{{ name(i, t) }}</h3>
                <p class="text-caption text-gw-muted">{{ t('problems.since', { date: date(i.startedAt) }) }} · {{ t('problems.resolvedOn', { date: date(i.resolvedAt!) }) }}</p>
              </div>
              @if (!readOnly()) {
                <button type="button" class="btn-text shrink-0 -mr-3" [disabled]="busy()" (click)="reopen(i)">{{ t('problems.reopen') }}</button>
              }
            </div>
            @for (n of i.notes; track $index) {
              <p class="mt-1 text-caption text-gw-muted break-words">{{ date(n.at) }} · {{ n.text }}</p>
            }
          </article>
        }
      </div>
    </section>

    @if (!readOnly()) {
      <app-problem-sheet [open]="sheetOpen()" [plantId]="store.plantId() ?? ''" [returnFocus]="trigger()"
                         (reported)="sheetOpen.set(false)" (cancelled)="sheetOpen.set(false)" />
    }
  `,
})
export class PlantProblemsComponent {
  readonly store = inject(PlantPageStore);
  private service = inject(PlantIssueService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  private usage = inject(UsageService);
  readonly pluralKey = pluralKey;

  readOnly = input(false);
  sheetOpen = signal(false);
  trigger = signal<HTMLElement | null>(null);
  noteFor = signal<string | null>(null);
  noteText = signal('');
  busy = signal(false);

  private mine = computed(() => this.service.issues().filter(i => i.plantId === this.store.plantId()));
  open = computed(() => this.mine().filter(i => i.status === 'open'));
  resolved = computed(() => this.mine().filter(i => i.status === 'resolved'));

  constructor() {
    void this.service.load();
  }

  name(i: PlantIssue, t: (k: string, p?: Record<string, unknown>) => string) { return issueName(i, t); }
  emoji(i: PlantIssue) { return PROBLEM_BY_KEY.get(i.key)?.emoji ?? '🌱'; }
  date(d: Date) { return formatPlantedDate(d, this.transloco.getActiveLang()); }

  openSheet(button: HTMLElement) {
    this.trigger.set(button);
    this.usage.track('problem.openSheet');
    this.sheetOpen.set(true);
  }

  startNote(i: PlantIssue) { this.noteFor.set(i.id); this.noteText.set(''); }

  saveNote(i: PlantIssue) { return this.run(async () => { await this.service.addNote(i.id, this.noteText().trim()); this.noteFor.set(null); }); }
  resolve(i: PlantIssue) { return this.run(async () => { await this.service.setStatus(i.id, 'resolved'); this.usage.track('problem.resolved'); }); }
  reopen(i: PlantIssue) { return this.run(() => this.service.setStatus(i.id, 'open')); }
  remove(i: PlantIssue) { return this.run(() => this.service.remove(i.id)); }

  private async run(action: () => Promise<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    try { await action(); }
    catch (err) {
      console.error('Problem update failed:', err);
      this.toast.error('problems.saveFailed', undefined, reportFor('updateProblem', err));
    } finally { this.busy.set(false); }
  }
}
