import { Location } from '@angular/common';

/**
 * True when this tab has navigated inside the app before, so
 * Location.back() stays in the app.
 *
 * Uses the router's page index (`ɵrouterPageId`) in history.state. It relies
 * on `canceledNavigationResolution: 'computed'` (see app.config.ts), in which
 * the router keeps the index consistent across back/forward and replaceUrl:
 * the first page of a tab (opened from a link, a notification or a reload)
 * has index 0. `navigationId` is not usable: it is rewritten on popstate and
 * replaceUrl, so a directly opened page can look as if it had history.
 */
export function hasInAppHistory(location: Location): boolean {
  const state = location.getState() as { ɵrouterPageId?: number } | null;
  return (state?.ɵrouterPageId ?? 0) > 0;
}
