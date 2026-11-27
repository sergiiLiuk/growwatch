import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

/**
 * Signed-out visitors go to Sign in if this device has signed in before,
 * otherwise to Create account (a first launch from the store).
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree([hasSignedInOnThisDevice() ? '/login' : '/register']);
};

function hasSignedInOnThisDevice(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.HAS_SIGNED_IN) === '1';
  } catch {
    return false;
  }
}