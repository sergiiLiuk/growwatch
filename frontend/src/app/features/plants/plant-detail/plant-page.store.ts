import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { finalize, firstValueFrom } from 'rxjs';
import { HarvestAmountInput, PlantAction, PlantActionService, PlantActionType } from '../../../core/services/plant-action.service';
import { PlantReminder, ReminderService } from '../../../core/services/reminder.service';
import { ToastService, reportFor } from '../../../core/services/toast.service';

/** How long the "Watered · Undo" bar stays. */
export const UNDO_MS = 5000;
/** Entries fetched for the care log; "See all (n)" counts these. */
export const CARE_LOG_FETCH_LIMIT = 500;

/** Action types with a reminder that the backend resets on log and rolls back on delete. */
const hasReminder = (type: PlantActionType) => type === 'water' || type === 'fertilize' || type === 'note';

/**
 * State of one plant page, shared by its sections. PlantDetailComponent
 * provides it, so each page gets its own: the care log, the reminders, which
 * tiles are saving, the undo bar and the note-sheet request.
 */
@Injectable()
export class PlantPageStore {
  private actionsApi = inject(PlantActionService);
  private remindersApi = inject(ReminderService);
  private toast = inject(ToastService);
  private undoTimer?: ReturnType<typeof setTimeout>;
  private reminderSeq = 0;
  private loadSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.undoTimer));
  }

  readonly plantId = signal<string | null>(null);
  /** The care log, newest first. */
  readonly actions = signal<PlantAction[]>([]);
  /** False from the start of a load until the care log has arrived (or failed). */
  readonly actionsLoaded = signal(false);
  readonly reminders = signal<PlantReminder[]>([]);
  /** Tiles with a log request in flight; further taps on them are ignored. */
  readonly busy = signal<ReadonlySet<PlantActionType>>(new Set());
  /** The entry the undo bar is about, for UNDO_MS after it was logged. */
  readonly lastLogged = signal<PlantAction | null>(null);
  /** True while the note sheet should be open (Note tile, or "Mark done" on a note reminder). */
  readonly noteRequested = signal(false);
  /** True while the harvest sheet should be open for a new harvest. */
  readonly harvestRequested = signal(false);
  /** The harvest entry whose amount is being edited. */
  readonly editingHarvest = signal<PlantAction | null>(null);
  readonly harvestSaving = signal(false);

  load(plantId: string) {
    const seq = ++this.loadSeq;
    // Drop everything of the previous planting; late responses for it are ignored.
    this.reminderSeq++;
    clearTimeout(this.undoTimer);
    this.plantId.set(plantId);
    this.actions.set([]);
    this.actionsLoaded.set(false);
    this.reminders.set([]);
    this.busy.set(new Set());
    this.lastLogged.set(null);
    this.noteRequested.set(false);
    this.harvestRequested.set(false);
    this.editingHarvest.set(null);
    this.actionsApi.list(plantId, CARE_LOG_FETCH_LIMIT).subscribe({
      next: list => { if (seq === this.loadSeq) { this.actions.set(list); this.actionsLoaded.set(true); } },
      error: err => {
        if (seq !== this.loadSeq) return;
        this.actionsLoaded.set(true);
        console.error('Failed to load the care log:', err);
        this.toast.error('common.loadFailedBody', undefined, reportFor('loadCareLog', err));
      },
    });
    this.refreshReminders();
  }

  refreshReminders() {
    const id = this.plantId();
    if (!id) return;
    const seq = ++this.reminderSeq;
    this.remindersApi.list(id).subscribe({
      next: list => { if (seq === this.reminderSeq) this.reminders.set(list); },
      error: err => {
        if (seq !== this.reminderSeq) return;
        console.error('Failed to load reminders:', err);
        this.toast.error('common.loadFailedBody', undefined, reportFor('loadReminders', err));
      },
    });
  }

  /** Logs an action now. A second tap on the same tile while the first is saving is ignored. */
  log(type: PlantActionType, note?: string, harvest?: HarvestAmountInput | null) {
    const id = this.plantId();
    if (!id || this.busy().has(type)) return;
    this.setBusy(type, true);
    this.actionsApi.log(id, type, note, harvest).pipe(finalize(() => this.setBusy(type, false))).subscribe({
      next: action => {
        this.actions.update(list => [action, ...list]);
        this.showUndo(action);
        // The backend reset the matching reminder; pull the fresh copy.
        if (hasReminder(type)) this.refreshReminders();
      },
      error: err => {
        console.error('Failed to log action:', err);
        this.toast.error('common.saveFailed', undefined, reportFor('logCare', err));
      },
    });
  }

  /** Saves a new amount for a harvest entry (a null amount clears it). */
  async updateHarvest(id: string, harvest: HarvestAmountInput): Promise<boolean> {
    this.harvestSaving.set(true);
    try {
      const updated = await firstValueFrom(this.actionsApi.updateHarvestAmount(id, harvest));
      this.actions.update(list => list.map(a => (a.id === id ? updated : a)));
      return true;
    } catch (err) {
      console.error('Failed to update harvest amount:', err);
      this.toast.error('common.saveFailed', undefined, reportFor('updateHarvest', err));
      return false;
    } finally {
      this.harvestSaving.set(false);
    }
  }

  /** Deletes the entry shown in the undo bar. */
  undo() {
    const last = this.lastLogged();
    if (!last) return;
    this.hideUndo();
    void this.removeAction(last.id);
  }

  /** Deletes a care-log entry. Resolves false (after showing an error) when that fails. */
  async removeAction(id: string): Promise<boolean> {
    const entry = this.actions().find(a => a.id === id);
    try {
      await firstValueFrom(this.actionsApi.remove(id));
    } catch (err) {
      console.error('Failed to remove action:', err);
      this.toast.error('common.deleteFailed');
      return false;
    }
    this.actions.update(list => list.filter(a => a.id !== id));
    if (this.lastLogged()?.id === id) this.hideUndo();
    // The backend rolled the matching reminder back; pull the fresh copy.
    if (entry && hasReminder(entry.type)) this.refreshReminders();
    return true;
  }

  private showUndo(action: PlantAction) {
    clearTimeout(this.undoTimer);
    this.lastLogged.set(action);
    this.undoTimer = setTimeout(() => this.lastLogged.set(null), UNDO_MS);
  }

  private hideUndo() {
    clearTimeout(this.undoTimer);
    this.lastLogged.set(null);
  }

  private setBusy(type: PlantActionType, on: boolean) {
    this.busy.update(prev => {
      const next = new Set(prev);
      if (on) next.add(type);
      else next.delete(type);
      return next;
    });
  }
}
