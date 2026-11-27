import { Component, ElementRef, OnDestroy, computed, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { IconComponent } from '../atoms/icon.component';
import { ToastListComponent } from '../atoms/toast-list.component';
import { DialogStackService } from './dialog-stack.service';

let nextDialogId = 0;

/**
 * Shared modal dialog built on the native <dialog> element (showModal), so
 * focus is trapped, the page behind is inert and scroll-locked, and Escape is
 * a close request.
 *
 * The parent owns the open state. Escape, the ✕ button and a backdrop tap only
 * emit `closed`; the parent sets `open` to false, or ignores the request while
 * it is saving. Body content goes in the default slot, footer buttons in an
 * element with the `dialog-actions` attribute (secondary first, primary last).
 */
@Component({
  selector: 'app-dialog',
  imports: [TranslocoPipe, IconComponent, ToastListComponent],
  // `title` is an input; drop the native attribute so the host shows no tooltip.
  host: { '[attr.title]': 'null' },
  styles: [`
    :host { display: contents; }
    dialog {
      margin: auto;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      width: calc(100% - 2rem);
      max-width: 24rem;
      max-height: 90dvh;
      overflow: visible;
    }
    dialog.sheet { max-width: 28rem; }
    dialog::backdrop { background: rgb(15 23 42 / 0.45); }
    .panel {
      display: flex;
      flex-direction: column;
      max-height: 90dvh;
      background: #ffffff;
      border-radius: 1rem;
      box-shadow: 0 12px 24px rgba(15, 23, 42, 0.1);
      overflow: hidden;
    }
    .handle { display: none; }
    .body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 1rem 1.25rem 0;
    }
    .body:has(+ .footer:empty) { padding-bottom: 1.25rem; }
    .footer { padding: 1.25rem; }
    .body:empty, .footer:empty { display: none; }
    @media (max-width: 639.98px) {
      dialog.sheet { width: 100%; max-width: 100%; margin: auto 0 0; }
      dialog.sheet .panel { border-radius: 1rem 1rem 0 0; padding-bottom: env(safe-area-inset-bottom); }
      dialog.sheet .handle {
        display: block;
        width: 2.5rem;
        height: 0.25rem;
        margin: 0.75rem auto 0;
        border-radius: 9999px;
        background: #e2e8f0;
      }
    }
  `],
  template: `
    <dialog #dialog
            [class.sheet]="variant() === 'sheet'"
            [attr.aria-labelledby]="titleId"
            [attr.aria-describedby]="subtitle() ? subtitleId : null"
            (cancel)="onCancel($event)"
            (close)="onNativeClose()"
            (mousedown)="onMouseDown($event)"
            (click)="onClick($event)">
      <div class="panel">
        @if (variant() === 'sheet') {
          <div class="handle" aria-hidden="true"></div>
        }
        <header class="flex items-start gap-2 pl-5 pr-2 pt-3">
          <div class="flex-1 min-w-0 pt-2">
            <h2 [id]="titleId" class="text-[16px] leading-6 font-semibold text-gw-text">{{ title() }}</h2>
            @if (subtitle()) {
              <p [id]="subtitleId" class="mt-1 text-[13px] leading-5 text-gw-muted">{{ subtitle() }}</p>
            }
          </div>
          <button type="button" (click)="requestClose()" [attr.aria-label]="'common.close' | transloco"
                  class="shrink-0 w-11 h-11 flex items-center justify-center rounded-full text-gw-muted hover:bg-gw-parchment hover:text-gw-text transition-colors">
            <app-icon name="x" class="w-5 h-5" />
          </button>
        </header>
        <div class="body"><ng-content /></div>
        <div class="footer"><ng-content select="[dialog-actions]" /></div>
      </div>
      @if (showToasts()) { <app-toast-list /> }
    </dialog>
  `,
})
export class DialogComponent implements OnDestroy {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(undefined);
  readonly variant = input<'sheet' | 'center'>('center');
  /** Element to focus on close; use when the opener is removed (e.g. a menu item). */
  readonly returnFocus = input<HTMLElement | null>(null);
  readonly closed = output<void>();

  private readonly uid = ++nextDialogId;
  readonly titleId = `gw-dialog-${this.uid}-title`;
  readonly subtitleId = `gw-dialog-${this.uid}-subtitle`;

  private readonly stack = inject(DialogStackService);
  /** Only the top-most open dialog hosts the toast list. */
  readonly showToasts = computed(() => this.stack.top() === this.uid);

  private readonly dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private returnFocusTo: HTMLElement | null = null;
  private pressStartedOnBackdrop = false;

  constructor() {
    effect(() => {
      const shouldOpen = this.open();
      const el = this.dialogRef().nativeElement;
      untracked(() => (shouldOpen ? this.show(el) : this.hide(el)));
    });
  }

  ngOnDestroy() {
    this.hide(this.dialogRef().nativeElement);
  }

  requestClose() {
    this.closed.emit();
  }

  /** Escape: never close by ourselves; ask the parent. */
  onCancel(event: Event) {
    // A non-cancelable cancel is a forced close; the close event reports it.
    if (!event.cancelable) return;
    event.preventDefault();
    this.closed.emit();
  }

  onMouseDown(event: MouseEvent) {
    this.pressStartedOnBackdrop = event.target === this.dialogRef().nativeElement;
  }

  /** A click whose target is the <dialog> itself landed on the backdrop. */
  onClick(event: MouseEvent) {
    const onBackdrop = event.target === this.dialogRef().nativeElement;
    if (onBackdrop && this.pressStartedOnBackdrop) this.closed.emit();
    this.pressStartedOnBackdrop = false;
  }

  /**
   * The browser can close a modal on its own (for example a second Escape
   * with no user activation). If that happens while the parent still has it
   * open, tell the parent so its state follows.
   */
  onNativeClose() {
    const el = this.dialogRef().nativeElement;
    if (this.open() && !el.open) {
      this.stack.pop(this.uid);
      this.restoreFocus();
      this.closed.emit();
    }
  }

  private show(el: HTMLDialogElement) {
    if (el.open || !el.isConnected) return;
    const active = document.activeElement;
    this.returnFocusTo = active instanceof HTMLElement && active !== document.body ? active : null;
    el.showModal();
    this.stack.push(this.uid);
  }

  private hide(el: HTMLDialogElement) {
    const wasOpen = el.open;
    this.stack.pop(this.uid);
    if (wasOpen) {
      el.close();
      this.restoreFocus();
    }
  }

  private restoreFocus() {
    const opener = this.returnFocusTo;
    this.returnFocusTo = null;
    const preferred = this.returnFocus();
    const target = preferred?.isConnected ? preferred : opener;
    if (target?.isConnected) target.focus();
  }
}
