import { Component, ElementRef, computed, input, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { IconComponent, IconName } from '../atoms/icon.component';

/**
 * Icon-only button: always 44x44 and always named. Project content instead of `icon` for an emoji or glyph.
 * To return focus, keep a ref: `viewChild<IconButtonComponent>('x')` and call `.focus()`.
 */
@Component({
  selector: 'app-icon-button',
  imports: [TranslocoDirective, IconComponent],
  host: { class: 'inline-flex', '[class.pointer-events-none]': 'disabled()' },
  template: `
    <button #btn type="button" *transloco="let t"
            [attr.aria-label]="t(label(), labelParams() ?? {})" [attr.title]="t(label(), labelParams() ?? {})" [attr.aria-expanded]="expanded()" [attr.aria-haspopup]="haspopup()"
            [attr.aria-pressed]="pressed()" [attr.aria-controls]="controls()" [attr.aria-disabled]="ariaDisabled() || null" [disabled]="disabled()"
            [class]="classes()">
      @if (icon(); as name) { <app-icon [name]="name" class="w-5 h-5" /> } @else { <ng-content /> }
    </button>
  `,
})
export class IconButtonComponent {
  icon = input<IconName | null>(null);
  label = input.required<string>();
  labelParams = input<Record<string, unknown> | null>(null);
  variant = input<'default' | 'danger'>('default');
  expanded = input<boolean | null>(null);
  haspopup = input<'menu' | null>(null);
  pressed = input<boolean | null>(null);
  controls = input<string | null>(null);
  disabled = input(false);
  /** Looks dimmed and says "disabled" to assistive tech, but stays focusable and clickable (the handler clamps). */
  ariaDisabled = input(false);

  private btn = viewChild.required<ElementRef<HTMLButtonElement>>('btn');

  protected classes = computed(() =>
    'min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-gw-muted transition-colors disabled:opacity-40 ' +
    (this.ariaDisabled() ? 'opacity-40 ' : '') +
    (this.variant() === 'danger'
      ? 'hover:bg-gw-red-light hover:text-gw-red-dark focus-visible:bg-gw-red-light focus-visible:text-gw-red-dark'
      : 'hover:bg-gw-surface-muted hover:text-gw-text'));

  focus() { this.btn().nativeElement.focus(); }
}
