import { afterNextRender, Directive, ElementRef, inject, output } from '@angular/core';

/**
 * Minimum keyboard pattern for a `role="menu"` container with `role="menuitem"` children:
 * focuses the first item when the menu appears; ArrowDown/ArrowUp move (wrapping), Home/End jump;
 * Tab asks the owner to close (`gwMenuClose`) so it can put focus back on the trigger first.
 * Escape is left to the owner, which also returns focus to the trigger.
 */
@Directive({
  selector: '[gwMenu]',
  host: { '(keydown)': 'onKeydown($event)' },
})
export class MenuDirective {
  private el = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Emits when Tab is pressed inside the menu. */
  readonly closeRequested = output<void>({ alias: 'gwMenuClose' });

  constructor() {
    afterNextRender(() => this.items()[0]?.focus());
  }

  private items(): HTMLElement[] {
    return Array.from(this.el.nativeElement.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'));
  }

  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Tab') { this.closeRequested.emit(); return; }
    const items = this.items();
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = i < 0 ? 0 : (i + 1) % items.length; break;
      case 'ArrowUp': next = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length; break;
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
      default: return;
    }
    event.preventDefault();
    items[next].focus();
  }
}
