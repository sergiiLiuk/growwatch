import { Component, computed, contentChild, effect, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { InputDirective } from './input.directive';

/** Label, control, hint and error as one unit; wires for/id/aria-describedby/aria-invalid. */
@Component({
  selector: 'app-field',
  imports: [TranslocoDirective],
  template: `
    <div class="flex flex-col gap-1.5" *transloco="let t">
      <label [attr.for]="control()?.id()" class="text-small font-medium text-gw-text">
        {{ t(label()) }}@if (required()) {<span aria-hidden="true"> *</span>}
      </label>
      <ng-content />
      @if (hint()) { <p [id]="hintId()" class="text-caption text-gw-muted">{{ t(hint()!) }}</p> }
      @if (error()) { <p [id]="errorId()" role="alert" class="text-small text-gw-red-dark">{{ t(error()!, errorParams()) }}</p> }
    </div>
  `,
})
export class FieldComponent {
  label = input.required<string>();
  hint = input<string | null>(null);
  error = input<string | null>(null);
  errorParams = input<Record<string, unknown>>({});
  required = input(false);

  protected control = contentChild(InputDirective);
  protected hintId = computed(() => { const c = this.control(); return c ? `${c.id()}-hint` : null; });
  protected errorId = computed(() => { const c = this.control(); return c ? `${c.id()}-error` : null; });

  constructor() {
    effect(() => {
      const c = this.control();
      if (!c) return;
      const ids = [this.hint() ? this.hintId() : null, this.error() ? this.errorId() : null].filter(Boolean);
      c.describedBy.set(ids.length ? ids.join(' ') : null);
      c.invalid.set(!!this.error());
      c.required.set(this.required());
    });
  }
}
