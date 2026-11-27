import { Component, inject } from '@angular/core';
import { DialogStackService } from '../dialog/dialog-stack.service';
import { ToastListComponent } from './toast-list.component';

/**
 * Shell toast host. While a modal dialog is open the page is inert, so the
 * dialog renders the list itself and this host renders nothing.
 */
@Component({
  selector: 'app-toasts',
  imports: [ToastListComponent],
  template: `@if (dialogs.count() === 0) { <app-toast-list /> }`,
})
export class ToastComponent {
  dialogs = inject(DialogStackService);
}
