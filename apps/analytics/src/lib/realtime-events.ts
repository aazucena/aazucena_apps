/** localStorage key LoginOverlay writes on login; other tabs see it as a `storage` event. */
export const LAST_LOGIN_KEY = 'az_last_login';
export const SESSION_STARTED_EVENT = 'az:session-started';

/** Tells the live feed a session now exists (login or renewal), so it can resume. */
export function announceSessionStarted(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SESSION_STARTED_EVENT));
}
