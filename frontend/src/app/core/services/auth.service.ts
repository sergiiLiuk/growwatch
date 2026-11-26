import { Injectable, signal, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { STORAGE_KEYS } from '../constants/storage-keys';

const TOKEN_KEY = STORAGE_KEYS.TOKEN;
const TIER_KEY = STORAGE_KEYS.TIER;
const ROLE_KEY = STORAGE_KEYS.ROLE;

export type SubscriptionTier = 'free' | 'plus' | 'pro';
export type UserRole = 'user' | 'superuser' | 'demo';

/** Re-exported so the auth pages can decide whether to render the Google button. */
export const GOOGLE_CLIENT_ID = environment.googleClientId;

export interface User {
  email: string;
  userId: string;
  role: UserRole;
  subscriptionTier: SubscriptionTier;
  emailVerified: boolean;
}

interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  exp: number;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private router = inject(Router);
  private _user = signal<User | null>(null);

  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly isSuperuser = computed(() => this._user()?.role === 'superuser');
  readonly isDemo = computed(() => this._user()?.role === 'demo');

  constructor() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      try {
        const payload = this.decodeToken(token);
        if (payload.exp * 1000 > Date.now()) {
          const tier = (localStorage.getItem(TIER_KEY) as SubscriptionTier | null) ?? 'free';
          // JWT role doesn't include 'demo' yet (legacy tokens), so trust ROLE_KEY when present.
          const storedRole = (localStorage.getItem(ROLE_KEY) as UserRole | null);
          const role: UserRole = storedRole ?? (payload.role as UserRole);
          this._user.set({
            email: payload.email,
            role,
            userId: payload.userId,
            subscriptionTier: tier,
            // JWT doesn't carry emailVerified; assume true and let refreshMe() correct it.
            emailVerified: true,
          });
          // Refresh from server so role/tier changes from another session apply
          this.refreshMe().catch(() => {/* non-fatal */});
        } else {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(TIER_KEY);
          localStorage.removeItem(ROLE_KEY);
          localStorage.removeItem(STORAGE_KEYS.LOCATION);
        }
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(TIER_KEY);
        localStorage.removeItem(ROLE_KEY);
          localStorage.removeItem(STORAGE_KEYS.LOCATION);
      }
    }
  }

  async login(email: string, password: string): Promise<void> {
    await this.authMutation(
      `mutation Login($email: String!, $password: String!) {
        login(email: $email, password: $password) { token email role userId subscriptionTier emailVerified }
      }`,
      { email, password },
      'login',
    );
  }

  async register(email: string, password: string): Promise<void> {
    await this.authMutation(
      `mutation Register($email: String!, $password: String!) {
        register(email: $email, password: $password) { token email role userId subscriptionTier emailVerified }
      }`,
      { email, password },
      'register',
    );
    // Fresh account on this device: reset the onboarding flag so the welcome
    // flow shows on the next home visit.
    this.resetOnboarding();
  }

  /**
   * Exchange a Google ID token (from the GSI button) for a GrowWatch session.
   * Backend either finds the existing user (by googleId or email) or creates
   * a fresh free-tier account. Email is always treated as verified.
   */
  async loginWithGoogle(credential: string): Promise<void> {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    const json = await res.json();
    if (!res.ok || json.error) throw new Error(json.error ?? 'Google sign-in failed');

    const { token, email: userEmail, role, userId, subscriptionTier, emailVerified, isNewUser } = json;
    const tier: SubscriptionTier = subscriptionTier ?? 'free';
    const userRole: UserRole = (role as UserRole) ?? 'user';
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TIER_KEY, tier);
    localStorage.setItem(ROLE_KEY, userRole);
    this._user.set({ email: userEmail, role: userRole, userId, subscriptionTier: tier, emailVerified: !!emailVerified });
    // Brand-new Google account: reset onboarding so the welcome flow appears.
    if (isNewUser) this.resetOnboarding();
  }

  /** Clear the onboarding flag so the welcome overlay shows again on next home visit. */
  private resetOnboarding() {
    try { localStorage.removeItem(STORAGE_KEYS.ONBOARDED); } catch { /* private mode */ }
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.plainMutation(
      `mutation RequestPasswordReset($email: String!) { requestPasswordReset(email: $email) }`,
      { email },
    );
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await this.plainMutation(
      `mutation ResetPassword($token: String!, $newPassword: String!) {
        resetPassword(token: $token, newPassword: $newPassword)
      }`,
      { token, newPassword },
    );
  }

  async requestEmailVerification(): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        query: `mutation RequestEmailVerification { requestEmailVerification }`,
      }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
  }

  /** Unauthenticated — used by the login screen when the user gets
   *  'auth.emailNotVerified' and needs the verification email re-sent. */
  async resendVerificationByEmail(email: string): Promise<void> {
    await this.plainMutation(
      `mutation ResendVerificationEmail($email: String!) { resendVerificationEmail(email: $email) }`,
      { email },
    );
  }

  async verifyEmail(token: string): Promise<void> {
    await this.plainMutation(
      `mutation VerifyEmail($token: String!) { verifyEmail(token: $token) }`,
      { token },
    );
    // Refresh the local user so emailVerified flips to true immediately.
    await this.refreshMe();
  }

  /** Whether the signed-in account has a password (false for Google-only accounts). */
  async accountHasPassword(): Promise<boolean> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: `query MyAccountHasPassword { myAccountHasPassword }` }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data.myAccountHasPassword === true;
  }

  /**
   * Permanently delete the signed-in user's account and all related data.
   * Pass `password` for accounts that have one, `confirmEmail` otherwise.
   */
  async deleteAccount(confirm: { password?: string; confirmEmail?: string }): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        query: `mutation DeleteMyAccount($password: String, $confirmEmail: String) { deleteMyAccount(password: $password, confirmEmail: $confirmEmail) }`,
        variables: confirm,
      }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
    // Wipe local state — same as logout — and bounce to login. Also reset the
    // onboarding flag so a fresh registration on this device shows the welcome
    // overlay again.
    this.resetOnboarding();
    this.logout();
  }

  /** Fetch the signed-in user's full data dump and trigger a browser download. */
  async exportMyData(): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error('Not signed in');
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        query: `query ExportMyData { exportMyData }`,
      }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
    const blob = new Blob([json.data.exportMyData], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `growwatch-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private async plainMutation(query: string, variables: Record<string, unknown>): Promise<void> {
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);
  }

  private async authMutation(query: string, variables: Record<string, unknown>, field: 'login' | 'register'): Promise<void> {
    const res = await fetch(environment.backendHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors[0].message);

    const { token, email: userEmail, role, userId, subscriptionTier, emailVerified } = json.data[field];
    const tier: SubscriptionTier = subscriptionTier ?? 'free';
    const userRole: UserRole = (role as UserRole) ?? 'user';
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TIER_KEY, tier);
    localStorage.setItem(ROLE_KEY, userRole);
    this._user.set({ email: userEmail, role: userRole, userId, subscriptionTier: tier, emailVerified: !!emailVerified });
  }

  async refreshMe(): Promise<void> {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    try {
      const res = await fetch(environment.backendHttpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          query: `query Me { me { email role userId subscriptionTier emailVerified } }`,
        }),
      });
      const json = await res.json();
      const m = json.data?.me;
      if (!m) return;
      const tier: SubscriptionTier = m.subscriptionTier ?? 'free';
      const userRole: UserRole = (m.role as UserRole) ?? 'user';
      localStorage.setItem(TIER_KEY, tier);
      localStorage.setItem(ROLE_KEY, userRole);
      this._user.set({ email: m.email, role: userRole, userId: m.userId, subscriptionTier: tier, emailVerified: !!m.emailVerified });
    } catch {
      // non-fatal
    }
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TIER_KEY);
    localStorage.removeItem(ROLE_KEY);
          localStorage.removeItem(STORAGE_KEYS.LOCATION);
    this._user.set(null);
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  getUserId(): string | null {
    return this._user()?.userId ?? null;
  }

  private decodeToken(token: string): TokenPayload {
    return JSON.parse(atob(token.split('.')[1]));
  }
}
