import { Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

let nextId = 1;

/**
 * The one switch: a full-width row button with role=switch and a 44x24 track.
 * Controlled: the parent owns `checked`, sets it optimistically on `(toggled)` and reverts on failure.
 */
@Component({
  selector: 'app-switch',
  imports: [TranslocoDirective],
  host: { class: 'block' },
  template: `
    <button type="button" role="switch" *transloco="let t"
            [attr.aria-checked]="checked()" [attr.aria-busy]="busy() || null" [disabled]="disabled()"
            [attr.aria-labelledby]="uid + '-label'"
            [attr.aria-describedby]="describedByAttr()"
            (click)="toggle()"
            class="w-full min-h-11 flex items-center gap-3 text-left rounded-xl disabled:opacity-50 disabled:cursor-not-allowed">
      <span class="flex-1 min-w-0">
        <span [id]="uid + '-label'" class="block text-body text-gw-text">{{ t(label(), labelParams() ?? {}) }}</span>
        @if (description()) { <span [id]="uid + '-desc'" class="block text-caption text-gw-muted mt-0.5">{{ t(description()!, descriptionParams() ?? {}) }}</span> }
      </span>
      <span aria-hidden="true" class="relative w-11 h-6 rounded-full shrink-0 transition-colors"
            [class.bg-gw-green-dark]="checked()" [class.bg-gw-border-strong]="!checked()">
        <!-- No dots in [class.x] bindings: Angular reads "translate-x-5.5" as class "translate-x-5" with unit "5". -->
        <span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-gw-sm transition-transform"
              [class.translate-x-5]="checked()" data-testid="switch-knob"></span>
      </span>
    </button>
  `,
})
export class SwitchComponent {
  protected readonly uid = `gw-switch-${nextId++}`;
  checked = input(false);
  label = input.required<string>();
  description = input<string | null>(null);
  labelParams = input<Record<string, unknown> | null>(null);
  descriptionParams = input<Record<string, unknown> | null>(null);
  /** Extra element id(s) that describe the switch (appended to aria-describedby). */
  describedBy = input<string | null>(null);
  protected describedByAttr = computed(() => [this.description() ? this.uid + '-desc' : null, this.describedBy()].filter(Boolean).join(' ') || null);
  disabled = input(false);
  busy = input(false);
  /** Emits the requested new value. */
  toggled = output<boolean>();

  toggle() {
    if (this.disabled() || this.busy()) return;
    this.toggled.emit(!this.checked());
  }
}
