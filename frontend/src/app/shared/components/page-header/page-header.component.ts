import { Component, ElementRef, input, viewChild } from '@angular/core';
import { BackLinkComponent } from '../back-link/back-link.component';

/** Page title row: optional Back, h1, optional subtitle, actions on the right. */
@Component({
  selector: 'app-page-header',
  imports: [BackLinkComponent],
  template: `
    <header class="mb-4">
      @if (backFallback(); as fb) { <div class="-ml-2 mb-1"><app-back-link [fallback]="fb" /></div> }
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 #heading tabindex="-1" class="text-page font-semibold text-gw-text outline-none">{{ title() }}</h1>
          @if (subtitle()) { <p class="text-small text-gw-muted mt-0.5">{{ subtitle() }}</p> }
        </div>
        <div class="flex items-center gap-1 shrink-0"><ng-content select="[actions]" /></div>
      </div>
    </header>
  `,
})
export class PageHeaderComponent {
  title = input.required<string>();
  subtitle = input<string | null>(null);
  backFallback = input<string | null>(null);

  private heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** Moves focus to the page heading (after in-page navigation). */
  focus() { this.heading().nativeElement.focus(); }
}
