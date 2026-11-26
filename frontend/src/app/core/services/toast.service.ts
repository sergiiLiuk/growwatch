import { Injectable, signal } from '@angular/core';

export type ToastKind = 'error' | 'success';

export interface Toast {
  id: number;
  kind: ToastKind;
  /** Transloco key; the component translates it. */
  key: string;
  params?: Record<string, unknown>;
}

const SUCCESS_MS = 4000;
const ERROR_MS = 7000;

/** Short status messages shown above the bottom navigation. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly list = signal<Toast[]>([]);
  readonly toasts = this.list.asReadonly();

  error(key: string, params?: Record<string, unknown>) { this.push('error', key, params, ERROR_MS); }
  success(key: string, params?: Record<string, unknown>) { this.push('success', key, params, SUCCESS_MS); }

  dismiss(id: number) {
    this.list.update(l => l.filter(t => t.id !== id));
  }

  private push(kind: ToastKind, key: string, params: Record<string, unknown> | undefined, ms: number) {
    if (this.list().some(t => t.kind === kind && t.key === key)) return;
    const id = this.nextId++;
    this.list.update(l => [...l, { id, kind, key, params }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}
