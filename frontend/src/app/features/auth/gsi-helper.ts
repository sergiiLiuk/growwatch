/**
 * Tiny wrapper around the Google Identity Services button. The GSI script is
 * not in index.html: loadGsiScript() injects it on demand, so only the
 * Sign in and Create account pages contact Google. Even after `onload`,
 * `google.accounts.id` can appear a moment later, so we still poll for it.
 *
 * Rendering is abortable: when the calling page is destroyed (AbortSignal
 * aborted, or its root element is no longer connected) the helpers stop and
 * return silently, with no timers left running.
 */
declare const google: any;

const GSI_SRC = 'https://accounts.google.com/gsi/client';
const GSI_LOAD_TIMEOUT_MS = 10_000;
let gsiScript: Promise<void> | null = null;

/**
 * Inject the GSI script once. Resolves when it has loaded; rejects if it
 * fails or takes longer than ~10 s (the next call then tries again).
 */
export function loadGsiScript(): Promise<void> {
  if (typeof google !== 'undefined' && google?.accounts?.id) return Promise.resolve();
  if (gsiScript) return gsiScript;
  gsiScript = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = () => {
      clearTimeout(timer);
      gsiScript = null;
      script.remove();
      reject(new Error('Google Identity Services failed to load'));
    };
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = fail;
    timer = setTimeout(fail, GSI_LOAD_TIMEOUT_MS);
    document.head.appendChild(script);
  });
  return gsiScript;
}

/**
 * Whether the current environment can host a GSI button at all. Currently
 * we let every browser try — if GSI fails to render or fails to authenticate
 * on a given platform, the calling component shows a small "sign-in failed"
 * notice and the email/password form still works.
 *
 * We only short-circuit for non-browser contexts (SSR) and cross-origin
 * iframes (where FedCM is fundamentally blocked by the browser).
 */
export function isGsiEnvironmentSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator === 'undefined') return false;
  // Inside an iframe — FedCM blocks third-party frames at the browser level.
  if (window.self !== window.top) return false;
  return true;
}

export interface GsiOptions {
  clientId: string;
  element: HTMLElement;
  /** Called with the raw Google ID token (JWT) once the user picks an account. */
  onCredential: (credential: string) => void;
  text?: 'signin_with' | 'signup_with' | 'continue_with';
  /** Approximate render width in pixels — GSI accepts a string. */
  width?: number;
  /** Abort when the calling page is destroyed. */
  signal?: AbortSignal;
}

/** Sleep that ends early (and clears its timer) when the signal aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}

/**
 * Initialise GSI and render a sign-in button into `element`. Returns when
 * rendering is complete (or silently when aborted / the element is gone);
 * throws if the GSI script never loads.
 */
export async function renderGsiButton(opts: GsiOptions): Promise<void> {
  const gone = () => !!opts.signal?.aborted || !opts.element.isConnected;
  await waitForGsi(6000, opts.signal);
  // GSI's internal module init is async even after `google.accounts.id` is
  // defined. On a cold page-load `renderButton` may throw or no-op on the
  // first try, so retry a couple of times with a short backoff.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (gone()) return;
    try {
      google.accounts.id.initialize({
        client_id: opts.clientId,
        callback: (resp: { credential: string }) => opts.onCredential(resp.credential),
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      // Match the rendered button width to the host container so it never
      // exceeds the surrounding form. GSI clamps width to [200, 400] and only
      // accepts a string of pixels.
      const measured = opts.element.clientWidth;
      const targetWidth = Math.max(200, Math.min(400, opts.width ?? (measured || 280)));
      google.accounts.id.renderButton(opts.element, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: opts.text ?? 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        width: String(targetWidth),
      });
      // Give GSI a tick to actually inject the iframe; if it didn't, retry.
      await sleep(150, opts.signal);
      if (gone()) return;
      if (opts.element.querySelector('iframe, [role="button"]')) return;
      lastErr = new Error('GSI renderButton produced no iframe');
    } catch (err) {
      lastErr = err;
    }
    await sleep(250 * (attempt + 1), opts.signal);
  }
  if (gone()) return;
  throw lastErr;
}

/**
 * Load the GSI script, wait for the host element to appear under `root` (it
 * may sit inside an `@if` or `*transloco` view that renders after
 * AfterViewInit), then render the button into it. Throws if the script fails
 * or times out, the host never appears, or GSI fails to render. Returns
 * silently if `signal` aborts or `root` is disconnected.
 */
export async function renderGsiButtonWhenReady(
  root: HTMLElement,
  selector: string,
  opts: Omit<GsiOptions, 'element'>,
): Promise<void> {
  const gone = () => !!opts.signal?.aborted || !root.isConnected;
  await loadGsiScript();
  if (gone()) return;
  let element: HTMLElement | null = null;
  for (let i = 0; i < 30; i++) {
    if (gone()) return;
    element = root.querySelector<HTMLElement>(selector);
    if (element) break;
    await sleep(100, opts.signal);
  }
  if (gone()) return;
  if (!element) throw new Error(`GSI host "${selector}" not found`);
  await renderGsiButton({ ...opts, element });
}

function waitForGsi(timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (signal?.aborted) return resolve();
      if (typeof google !== 'undefined' && google?.accounts?.id) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error('Google Identity Services failed to load'));
      setTimeout(check, 100);
    };
    check();
  });
}
