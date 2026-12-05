import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { LANGUAGES, isLocale } from '../../core/utils/device-locale';
import { IconComponent } from './atoms/icon.component';

/**
 * Language picker on the sign-in and register pages: a compact drop-down, so it
 * stays the same size however many languages are added. Names are written in
 * their own language; the phone shows its own picker.
 */
@Component({
  selector: 'app-language-switch',
  imports: [IconComponent],
  host: { class: 'flex justify-center' },
  template: `
    <label class="relative inline-flex items-center">
      <span class="sr-only">Language / Sprog</span>
      <select (change)="choose($any($event.target).value)" data-testid="language-select"
              class="appearance-none min-h-11 pl-3 pr-8 rounded-xl bg-transparent text-small text-gw-muted cursor-pointer hover:text-gw-text hover:bg-gw-surface-muted">
        @for (l of languages; track l.code) {
          <option [value]="l.code" [attr.lang]="l.code" [selected]="active() === l.code">{{ l.label }}</option>
        }
      </select>
      <app-icon name="chevron-down" class="absolute right-2.5 w-4 h-4 text-gw-muted pointer-events-none" />
    </label>
  `,
})
export class LanguageSwitchComponent {
  private settings = inject(UserSettingsService);
  private transloco = inject(TranslocoService);

  readonly languages = LANGUAGES;
  readonly active = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  choose(code: string) {
    if (!isLocale(code)) return;
    this.settings.chooseDeviceLocale(code);
    this.transloco.setActiveLang(code);
  }
}
