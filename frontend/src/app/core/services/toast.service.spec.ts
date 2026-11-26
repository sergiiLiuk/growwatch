import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('adds an error toast with its translation key', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    expect(svc.toasts().map(t => [t.kind, t.key])).toEqual([['error', 'common.saveFailed']]);
  });

  it('removes a toast after its timeout', () => {
    const svc = new ToastService();
    svc.success('common.save');
    vi.advanceTimersByTime(3999);
    expect(svc.toasts().length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(svc.toasts().length).toBe(0);
  });

  it('keeps errors on screen longer than successes', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    vi.advanceTimersByTime(4000);
    expect(svc.toasts().length).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(svc.toasts().length).toBe(0);
  });

  it('does not stack the same message twice', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    svc.error('common.saveFailed');
    expect(svc.toasts().length).toBe(1);
  });

  it('shows the same message again after it expired', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    vi.advanceTimersByTime(7000);
    expect(svc.toasts().length).toBe(0);
    svc.error('common.saveFailed');
    expect(svc.toasts().length).toBe(1);
  });

  it('stacks different messages in order of arrival', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    svc.error('common.deleteFailed');
    expect(svc.toasts().map(t => t.key)).toEqual(['common.saveFailed', 'common.deleteFailed']);
  });

  it('dismisses a toast by id', () => {
    const svc = new ToastService();
    svc.error('common.saveFailed');
    svc.dismiss(svc.toasts()[0].id);
    expect(svc.toasts().length).toBe(0);
  });
});
