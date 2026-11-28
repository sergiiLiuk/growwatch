const BACKEND_KEY = /^(auth|account|plant|reminder|ai)\.[A-Za-z]+$/;

/** The translation key for an error: the backend's key when it sent one, else `fallback`. */
export function errorKey(err: unknown, fallback = 'common.genericError'): string {
  const msg = String((err as { message?: unknown } | null | undefined)?.message ?? '');
  return BACKEND_KEY.test(msg) ? msg : fallback;
}
