import { Injectable, computed, signal } from '@angular/core';

/** Tracks open modal dialogs, most recently opened last. */
@Injectable({ providedIn: 'root' })
export class DialogStackService {
  private readonly ids = signal<number[]>([]);
  readonly count = computed(() => this.ids().length);
  readonly top = computed(() => this.ids().at(-1) ?? null);

  push(id: number) {
    if (this.ids().includes(id)) return;
    this.ids.update(l => [...l, id]);
  }

  pop(id: number) {
    if (!this.ids().includes(id)) return;
    this.ids.update(l => l.filter(x => x !== id));
  }
}
