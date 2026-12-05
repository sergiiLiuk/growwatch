import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { InstallService } from './core/services/install.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
  styles: [`:host { display: block; height: 100dvh; }`],
})
export class App {
  // Created at start so the browser's one-off install offer isn't missed.
  private install = inject(InstallService);
}
