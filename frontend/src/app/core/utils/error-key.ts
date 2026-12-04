const BACKEND_KEY = /^(auth|account|plant|place|reminder|ai|feedback)\.[A-Za-z]+$/;

/** True when the message is a translation key sent by the backend. */
export function isBackendKey(message: string): boolean {
  return BACKEND_KEY.test(message);
}

/** The translation key for an error: the backend's key when it sent one, else `fallback`. */
export function errorKey(err: unknown, fallback = 'common.genericError'): string {
  const msg = String((err as { message?: unknown } | null | undefined)?.message ?? '');
  return isBackendKey(msg) ? msg : fallback;
}
