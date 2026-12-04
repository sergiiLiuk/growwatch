import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARE_LOG_FETCH_LIMIT, PlantPageStore, UNDO_MS } from './plant-page.store';
import { PlantAction, PlantActionService, PlantActionType } from '../../../core/services/plant-action.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';

const action = (id: string, type: PlantActionType = 'water', iso = '2026-11-28T08:00:00Z'): PlantAction =>
  ({ id, plantId: 'p1', type, note: null, createdAt: new Date(iso) });

describe('PlantPageStore', () => {
  let logResult: Subject<PlantAction>;
  let api: { list: ReturnType<typeof vi.fn>; log: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  let reminders: { list: ReturnType<typeof vi.fn> };
  let toast: { error: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn> };
  let store: PlantPageStore;

  /** Finishes the pending log request with `a`. */
  const finishLog = (a: PlantAction) => { logResult.next(a); logResult.complete(); };

  beforeEach(() => {
    logResult = new Subject<PlantAction>();
    api = {
      list: vi.fn(() => of([action('a0', 'prune', '2026-11-20T08:00:00Z')])),
      log: vi.fn(() => logResult),
      remove: vi.fn(() => of(true)),
    };
    reminders = { list: vi.fn(() => of([])) };
    toast = { error: vi.fn(), success: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        PlantPageStore,
        { provide: PlantActionService, useValue: api },
        { provide: ReminderService, useValue: reminders },
        { provide: ToastService, useValue: toast },
      ],
    });
    store = TestBed.inject(PlantPageStore);
    store.load('p1');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('loads the whole care log and the reminders', () => {
    expect(api.list).toHaveBeenCalledWith('p1', CARE_LOG_FETCH_LIMIT);
    expect(store.actions().map(a => a.id)).toEqual(['a0']);
    expect(reminders.list).toHaveBeenCalledWith('p1');
  });

  it('ignores a second tap on the same tile while the first is saving', () => {
    store.log('water');
    store.log('water');
    expect(api.log).toHaveBeenCalledTimes(1);
    expect(store.busy().has('water')).toBe(true);
    finishLog(action('a1'));
    expect(store.busy().has('water')).toBe(false);
    expect(store.actions().map(a => a.id)).toEqual(['a1', 'a0']);
  });

  it('lets another tile log while one is saving', () => {
    store.log('water');
    store.log('prune');
    expect(api.log).toHaveBeenCalledTimes(2);
  });

  it('frees the tile and shows an error when logging fails', () => {
    api.log.mockReturnValueOnce(throwError(() => new Error('offline')));
    store.log('water');
    expect(store.busy().has('water')).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('common.saveFailed', undefined, expect.objectContaining({ action: 'logCare' }));
  });

  it('shows the undo bar for 5 seconds and refreshes reminders after watering', () => {
    vi.useFakeTimers();
    reminders.list.mockClear();
    store.log('water');
    finishLog(action('a1'));
    expect(store.lastLogged()?.id).toBe('a1');
    expect(reminders.list).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UNDO_MS);
    expect(store.lastLogged()).toBeNull();
  });

  it('does not refresh reminders after pruning', () => {
    reminders.list.mockClear();
    store.log('prune');
    finishLog(action('a1', 'prune'));
    expect(reminders.list).not.toHaveBeenCalled();
  });

  it('undo deletes the entry and refreshes the reminders', async () => {
    store.log('water');
    finishLog(action('a1'));
    reminders.list.mockClear();
    store.undo();
    expect(store.lastLogged()).toBeNull();
    await vi.waitFor(() => expect(store.actions().map(a => a.id)).toEqual(['a0']));
    expect(api.remove).toHaveBeenCalledWith('a1');
    expect(reminders.list).toHaveBeenCalledTimes(1);
  });

  it('restarts the undo timer on a second log', () => {
    vi.useFakeTimers();
    store.log('water');
    finishLog(action('a1'));
    vi.advanceTimersByTime(3000);
    logResult = new Subject<PlantAction>();
    store.log('prune');
    finishLog(action('a2', 'prune'));
    vi.advanceTimersByTime(3000);
    expect(store.lastLogged()?.id).toBe('a2');
    vi.advanceTimersByTime(2000);
    expect(store.lastLogged()).toBeNull();
  });

  it('does nothing when undo is used after the bar is gone', () => {
    vi.useFakeTimers();
    store.log('water');
    finishLog(action('a1'));
    vi.advanceTimersByTime(UNDO_MS);
    store.undo();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('keeps the latest reminders when responses arrive out of order', () => {
    const first = new Subject<never[]>();
    const second = new Subject<never[]>();
    reminders.list.mockReturnValueOnce(first).mockReturnValueOnce(second);
    store.refreshReminders();
    store.refreshReminders();
    const newer = [{ id: 'new' }] as never[];
    second.next(newer);
    first.next([{ id: 'old' }] as never[]);
    expect(store.reminders()).toBe(newer);
  });

  it('keeps only the data of the last planting loaded', () => {
    const first = new Subject<PlantAction[]>();
    const second = new Subject<PlantAction[]>();
    api.list.mockReturnValueOnce(first).mockReturnValueOnce(second);
    store.load('A');
    store.load('B');
    second.next([action('b1')]);
    first.next([action('a1')]);
    expect(store.plantId()).toBe('B');
    expect(store.actions().map(a => a.id)).toEqual(['b1']);
    expect(store.lastLogged()).toBeNull();
  });

  it('shows an error when the care log fails to load', () => {
    api.list.mockReturnValueOnce(throwError(() => new Error('offline')));
    store.load('p1');
    expect(toast.error).toHaveBeenCalledWith('common.loadFailedBody', undefined, expect.objectContaining({ action: 'loadCareLog' }));
  });

  it('keeps the entry and shows an error when deleting fails', async () => {
    api.remove.mockReturnValue(throwError(() => new Error('offline')));
    expect(await store.removeAction('a0')).toBe(false);
    expect(store.actions().map(a => a.id)).toEqual(['a0']);
    expect(toast.error).toHaveBeenCalledWith('common.deleteFailed');
  });
});
