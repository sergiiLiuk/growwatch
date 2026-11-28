import { describe, expect, it } from 'vitest';
import { errorKey } from './error-key';

describe('errorKey', () => {
  it('passes backend keys through', () => {
    expect(errorKey(new Error('auth.emailTaken'))).toBe('auth.emailTaken');
    expect(errorKey(new Error('plant.notFound'))).toBe('plant.notFound');
    expect(errorKey(new Error('reminder.invalidTime'))).toBe('reminder.invalidTime');
  });
  it('falls back for plain messages and network errors', () => {
    expect(errorKey(new Error('Plant not found'))).toBe('common.genericError');
    expect(errorKey(new TypeError('Failed to fetch'))).toBe('common.genericError');
    expect(errorKey(undefined)).toBe('common.genericError');
  });
  it('uses a custom fallback', () => {
    expect(errorKey(new Error('boom'), 'auth.loginFailed')).toBe('auth.loginFailed');
  });
});
