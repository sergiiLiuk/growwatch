import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallService } from './install.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36';

describe('InstallService', () => {
  let store: Map<string, string>;
  const setup = (userAgent: string, standalone = false) => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 0, standalone });
    return TestBed.inject(InstallService);
  };
  const offerInstall = (outcome: 'accepted' | 'dismissed' = 'accepted') => {
    const e = Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome }) });
    window.dispatchEvent(e);
    return e;
  };

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the Share steps on iPhone, and nothing once installed or on desktop', () => {
    expect(setup(IPHONE).mode()).toBe('ios');
    TestBed.resetTestingModule();
    expect(setup(IPHONE, true).mode()).toBeNull();
    TestBed.resetTestingModule();
    const desktop = setup(DESKTOP);
    offerInstall();
    expect(desktop.mode()).toBeNull();
  });

  it('on Android offers Install once the browser does, and hides after installing', async () => {
    const s = setup(ANDROID);
    expect(s.mode()).toBeNull();
    const e = offerInstall();
    expect(s.mode()).toBe('prompt');
    await s.install();
    expect(e.prompt).toHaveBeenCalled();
    expect(s.mode()).toBeNull();
  });

  it('keeps Install app in Settings after Not now, with the browser-menu steps when there is no offer', () => {
    const s = setup(ANDROID);
    s.dismiss();
    expect(s.settingsMode()).toBe('menu');
    offerInstall();
    expect(s.settingsMode()).toBe('prompt');
    expect(s.mode()).toBeNull();
  });

  it('stays closed after Not now, also next time', () => {
    const s = setup(IPHONE);
    s.dismiss();
    expect(s.mode()).toBeNull();
    expect(store.get(STORAGE_KEYS.INSTALL_HINT_DISMISSED)).toBe('1');
    TestBed.resetTestingModule();
    expect(setup(IPHONE).mode()).toBeNull();
  });
});
