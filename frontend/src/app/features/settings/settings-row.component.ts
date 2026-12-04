import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/components/atoms/icon.component';

/** One row of the Settings list: icon, label, optional line under it or value on the right, chevron. Opens a sub-page. */
@Component({
  selector: 'app-settings-row',
  imports: [RouterLink, IconComponent],
  template: `
    <a [routerLink]="link()" class="flex items-center gap-3 px-4 py-3 min-h-14 hover:bg-gw-surface-muted transition-colors">
      <span class="text-title leading-none w-6 text-center shrink-0" aria-hidden="true">{{ icon() }}</span>
      <span class="flex-1 min-w-0">
        <span class="block text-body text-gw-text">{{ label() }}</span>
        @if (sub()) { <span class="block text-small text-gw-muted truncate">{{ sub() }}</span> }
      </span>
      @if (value()) { <span class="text-small text-gw-muted shrink-0 truncate max-w-40">{{ value() }}</span> }
      <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted shrink-0" />
    </a>
  `,
  host: { class: 'block' },
})
export class SettingsRowComponent {
  readonly link = input.required<string>();  readonly icon = input.required<string>();
  /** Already translated. */
  readonly label = input.required<string>();
  readonly sub = input<string | null>(null);
  readonly value = input<string | null>(null);
}
