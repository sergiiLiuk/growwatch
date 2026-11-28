import { Component, input, model } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * Five-star rating as a radio group: one tab stop (the selected star, else the first),
 * arrow keys move and select, tapping the selected star clears it (value 0 = no rating).
 */
@Component({
  selector: 'app-star-rating',
  imports: [TranslocoDirective],
  host: { class: 'block' },
  template: `
    <div role="radiogroup" [attr.aria-labelledby]="labelledBy()" class="flex items-center gap-2" *transloco="let t">
      @for (n of scale; track n) {
        <button type="button" role="radio" [attr.aria-checked]="value() === n"
                [attr.tabindex]="tabbable(n) ? 0 : -1"
                [attr.aria-label]="t('harvest.starLabel', { n, label: t(scaleKey() + '.' + n) })"
                (click)="choose(n)" (keydown)="onKey($event, n)"
                class="flex-1 min-h-11 rounded-xl border text-lead transition-colors"
                [class.border-gw-green-dark]="value() === n"
                [class.bg-gw-green-light]="value() === n"
                [class.border-gw-border-strong]="value() !== n">
          <span aria-hidden="true">{{ n <= value() ? '★' : '☆' }}</span>
        </button>
      }
    </div>
  `,
})
export class StarRatingComponent {
  /** 0 means no rating. */
  value = model(0);
  /** Id of the element that labels the group. */
  labelledBy = input.required<string>();
  /** Translation prefix of the per-star descriptions, e.g. `harvest.tasteScale`. */
  scaleKey = input.required<string>();

  readonly scale = [1, 2, 3, 4, 5];

  tabbable(n: number): boolean {
    return this.value() === 0 ? n === 1 : this.value() === n;
  }

  choose(n: number) {
    this.value.update(v => (v === n ? 0 : n));
  }

  onKey(event: KeyboardEvent, n: number) {
    let next: number;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(5, (this.value() || n) + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(1, (this.value() || n) - 1);
    else return;
    event.preventDefault();
    this.value.set(next);
    const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button');
    buttons?.[next - 1]?.focus();
  }
}
