import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MenuDirective } from './menu.directive';

@Component({
  imports: [MenuDirective],
  template: `
    @if (open()) {
      <div role="menu" gwMenu (gwMenuClose)="closed.set(true)">
        <button role="menuitem" type="button">A</button>
        <button role="menuitem" type="button">B</button>
        <button role="menuitemradio" aria-checked="false" type="button">C</button>
      </div>
    }`,
})
class Host { open = signal(true); closed = signal(false); }

describe('MenuDirective', () => {
  let f: ReturnType<typeof TestBed.createComponent<Host>>;
  const items = () => Array.from<HTMLElement>(f.nativeElement.querySelectorAll('[role^="menuitem"]'));
  const press = (key: string) => {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    (document.activeElement as HTMLElement).dispatchEvent(ev);
    return ev;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    f = TestBed.createComponent(Host);
    document.body.appendChild(f.nativeElement);
    f.detectChanges();
    await f.whenStable();
  });

  it('focuses the first item on open', () => {
    expect(document.activeElement).toBe(items()[0]);
  });

  it('moves with ArrowDown/ArrowUp and wraps', () => {
    press('ArrowDown'); expect(document.activeElement).toBe(items()[1]);
    press('ArrowDown'); press('ArrowDown'); expect(document.activeElement).toBe(items()[0]);
    press('ArrowUp'); expect(document.activeElement).toBe(items()[2]);
  });

  it('jumps with Home and End', () => {
    press('End'); expect(document.activeElement).toBe(items()[2]);
    press('Home'); expect(document.activeElement).toBe(items()[0]);
  });

  it('asks to close on Tab without cancelling it', () => {
    const ev = press('Tab');
    expect(f.componentInstance.closed()).toBe(true);
    expect(ev.defaultPrevented).toBe(false);
  });
});
