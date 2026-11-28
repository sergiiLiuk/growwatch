import { Directive, ElementRef, computed, inject, input, signal } from '@angular/core';

let nextId = 1;

/**
 * Marks the control inside <app-field>; app-field drives its id and ARIA. One look for every input/select/textarea.
 * `<input gwInput>` is full width; `<input gwInput="inline">` drops w-full (time, interval, stepper controls).
 */
@Directive({
  selector: 'input[gwInput], select[gwInput], textarea[gwInput]',
  host: {
    '[id]': 'id()',
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.aria-invalid]': 'invalid() ? "true" : null',
    '[attr.aria-required]': 'required() ? "true" : null',
    class: 'min-h-11 px-3 py-2 rounded-xl border bg-white text-body text-gw-text placeholder:text-gw-muted disabled:opacity-50',
    '[class.w-full]': 'variant() !== "inline"',
    '[class.border-gw-border-strong]': '!invalid()',
    '[class.border-gw-red-dark]': 'invalid()',
  },
})
export class InputDirective {
  readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);
  /** A static or bound `id` on the element wins over the generated one. */
  readonly idIn = input<string | undefined>(undefined, { alias: 'id' });
  readonly variant = input<'block' | 'inline' | ''>('block', { alias: 'gwInput' });
  private readonly auto = `gw-field-${nextId++}`;
  readonly id = computed(() => this.idIn() || this.auto);
  readonly describedBy = signal<string | null>(null);
  readonly invalid = signal(false);
  readonly required = signal(false);
}

/** A native checkbox with the app's colour; pair it with a <label>. */
@Directive({
  selector: 'input[type=checkbox][gwCheckbox]',
  host: { class: 'w-5 h-5 shrink-0 accent-gw-green-dark cursor-pointer' },
})
export class CheckboxDirective {}
