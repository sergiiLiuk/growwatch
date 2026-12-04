import { Injectable, signal } from '@angular/core';

export type ToastKind = 'error' | 'success';

export interface Toast {
  id: number;
  kind: ToastKind;
  /** Transloco key; the component translates it. */
  key: string;
  params?: Record<string, unknown>;
  /** Set when the toast offers a Report button. */
  report?: ToastReport;
}

/** What failed, for the Report button on an error toast. */
export interface ToastReport {
  /** Short action name, e.g. 'logCare'. */
  action: string;
  /** The error message, capped. */
  detail?: string;
}

/** A report context for toast.error(): the action plus the caught error's message. */
export function reportFor(action: string, err?: unknown): ToastReport {
  const raw = err instanceof Error ? err.message : err == null ? '' : String(err);
  const detail = raw.trim().slice(0, 120);
  return detail ? { action, detail } : { action };
}

const SUCCESS_MS = 4000;
const ERROR_MS = 7000;
/** More time to tap Report. */
const REPORT_MS = 12000;

/** Short status messages shown above the bottom navigation. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly list = signal<Toast[]>([]);
  readonly toasts = this.list.asReadonly();

  error(key: string, params?: Record<string, unknown>, report?: ToastReport) {
    this.push('error', key, params, report ? REPORT_MS : ERROR_MS, report);
  }
  success(key: string, params?: Record<string, unknown>) { this.push('success', key, params, SUCCESS_MS); }

  dismiss(id: number) {
    this.list.update(l => l.filter(t => t.id !== id));
  }

  private push(kind: ToastKind, key: string, params: Record<string, unknown> | undefined, ms: number, report?: ToastReport) {
    const same = this.list().find(t => t.kind === kind && t.key === key);
    if (same) {
      // A later error with a report context adds Report to the identical toast already showing.
      if (report && !same.report) this.list.update(l => l.map(t => (t.id === same.id ? { ...t, report } : t)));
      return;
    }
    const id = this.nextId++;
    this.list.update(l => [...l, { id, kind, key, params, report }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}
