import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackService } from '../../../core/services/feedback.service';
import { ToastService } from '../../../core/services/toast.service';
import { ToastComponent } from '../atoms/toast.component';
import { DialogComponent } from './dialog.component';
import { DialogStackService } from './dialog-stack.service';

@Component({
  imports: [DialogComponent, ToastComponent],
  template: `
    <button id="opener" type="button">Open</button>
    <app-toasts />
    <app-dialog [open]="open()" [returnFocus]="returnFocus()" title="Remove tomato?" subtitle="This can't be undone." (closed)="onClosed()">
      <p id="inside">Body text</p>
      <div dialog-actions><button id="confirm" type="button">Remove</button></div>
    </app-dialog>
  `,
})
class HostComponent {
  open = signal(false);
  returnFocus = signal<HTMLElement | null>(null);
  closedCount = 0;
  onClosed() { this.closedCount++; }
}

// jsdom implements HTMLDialogElement and its `open` attribute, but not
// showModal()/close(). Minimal stand-ins: they toggle `open`, and close()
// fires the `close` event like a browser does.
const proto = HTMLDialogElement.prototype as any;
const original = { showModal: proto.showModal, close: proto.close };

describe('DialogComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let dialog: HTMLDialogElement;
  const q = <T extends Element>(sel: string) => fixture.nativeElement.querySelector(sel) as T;

  beforeAll(() => {
    proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  afterAll(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  async function render() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function setOpen(value: boolean) {
    host.open.set(value);
    await render();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: { common: { close: 'Close', dismiss: 'Dismiss' }, t: { x: 'Saved' } } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: FeedbackService, useValue: { open: vi.fn() } }],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    // Focus only works on attached elements.
    document.body.appendChild(fixture.nativeElement);
    await render();
    dialog = q<HTMLDialogElement>('dialog');
  });

  it('opens when open becomes true and is labelled by its title and subtitle', async () => {
    expect(dialog.open).toBe(false);
    await setOpen(true);
    expect(dialog.open).toBe(true);
    const labelId = dialog.getAttribute('aria-labelledby')!;
    expect(q(`#${labelId}`).textContent!.trim()).toBe('Remove tomato?');
    const descId = dialog.getAttribute('aria-describedby')!;
    expect(q(`#${descId}`).textContent!.trim()).toBe("This can't be undone.");
  });

  it('closes when open becomes false', async () => {
    await setOpen(true);
    await setOpen(false);
    expect(dialog.open).toBe(false);
    expect(host.closedCount).toBe(0);
  });

  it('emits closed on Escape and does not close by itself', async () => {
    await setOpen(true);
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(host.closedCount).toBe(1);
    expect(dialog.open).toBe(true);
  });

  it('emits closed on a backdrop click', async () => {
    await setOpen(true);
    dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.closedCount).toBe(1);
    expect(dialog.open).toBe(true);
  });

  it('does not emit closed for clicks inside', async () => {
    await setOpen(true);
    const inside = q<HTMLElement>('#inside');
    inside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    inside.click();
    q<HTMLButtonElement>('#confirm').click();
    expect(host.closedCount).toBe(0);
  });

  it('does not emit closed when a drag starts inside and ends on the backdrop', async () => {
    await setOpen(true);
    q<HTMLElement>('#inside').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.closedCount).toBe(0);
  });

  it('emits closed from the labelled close button', async () => {
    await setOpen(true);
    const close = q<HTMLButtonElement>('button[aria-label="Close"]');
    expect(close).toBeTruthy();
    close.click();
    expect(host.closedCount).toBe(1);
  });

  it('returns focus to the element that had it before opening', async () => {
    const opener = q<HTMLButtonElement>('#opener');
    opener.focus();
    await setOpen(true);
    q<HTMLButtonElement>('#confirm').focus();
    await setOpen(false);
    expect(document.activeElement).toBe(opener);
  });

  it('focuses returnFocus when the captured opener has been detached', async () => {
    const menuItem = document.createElement('button');
    document.body.appendChild(menuItem);
    menuItem.focus();
    host.returnFocus.set(q<HTMLButtonElement>('#opener'));
    await setOpen(true);
    menuItem.remove();
    q<HTMLButtonElement>('#confirm').focus();
    await setOpen(false);
    expect(document.activeElement).toBe(q('#opener'));
  });

  it('does not steal focus for a closed dialog when another dialog opens and closes', async () => {
    @Component({
      imports: [DialogComponent],
      template: `
        <button id="a-return" type="button">A</button>
        <button id="b-opener" type="button">B</button>
        <app-dialog [open]="false" [returnFocus]="aReturn" title="A" />
        <app-dialog [open]="bOpen()" title="B" />
      `,
    })
    class TwoHost {
      bOpen = signal(false);
      aReturn: HTMLElement | null = null;
    }
    const f = TestBed.createComponent(TwoHost);
    document.body.appendChild(f.nativeElement);
    f.componentInstance.aReturn = f.nativeElement.querySelector('#a-return');
    f.detectChanges();
    await f.whenStable();
    const bOpener = f.nativeElement.querySelector('#b-opener') as HTMLElement;
    bOpener.focus();
    f.componentInstance.bOpen.set(true);
    f.detectChanges();
    await f.whenStable();
    f.componentInstance.bOpen.set(false);
    f.detectChanges();
    await f.whenStable();
    expect(document.activeElement).toBe(bOpener);
    f.nativeElement.remove();
  });

  it('reports a close forced by the browser', async () => {
    await setOpen(true);
    dialog.close();
    expect(host.closedCount).toBe(1);
  });

  it('renders the toast list inside the open dialog and hides the shell host', async () => {
    TestBed.inject(ToastService).success('t.x');
    await render();
    expect(q('app-toasts [role=status]')).toBeTruthy();
    expect(dialog.querySelector('[role=status]')).toBeNull();
    await setOpen(true);
    expect(dialog.querySelector('[role=status]')).toBeTruthy();
    expect(q('app-toasts [role=status]')).toBeNull();
    expect(TestBed.inject(DialogStackService).count()).toBe(1);
    await setOpen(false);
    expect(dialog.querySelector('[role=status]')).toBeNull();
    expect(q('app-toasts [role=status]')).toBeTruthy();
    expect(TestBed.inject(DialogStackService).count()).toBe(0);
  });

  it('ignores a non-cancelable cancel and a stale close event', async () => {
    await setOpen(true);
    dialog.dispatchEvent(new Event('cancel', { cancelable: false }));
    expect(host.closedCount).toBe(0);
    dialog.dispatchEvent(new Event('close')); // dialog still open
    expect(host.closedCount).toBe(0);
  });
});
