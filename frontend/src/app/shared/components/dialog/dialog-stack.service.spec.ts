import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DialogStackService } from './dialog-stack.service';

describe('DialogStackService', () => {
  it('tracks the top-most dialog and ignores double push/pop', () => {
    const s = TestBed.inject(DialogStackService);
    expect(s.count()).toBe(0);
    expect(s.top()).toBeNull();
    s.push(1); s.push(1); s.push(2);
    expect(s.count()).toBe(2);
    expect(s.top()).toBe(2);
    s.pop(2); s.pop(2);
    expect(s.count()).toBe(1);
    expect(s.top()).toBe(1);
    s.pop(1);
    expect(s.count()).toBe(0);
  });
});
