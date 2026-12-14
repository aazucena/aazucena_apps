/**
 * Console errors the hermetic dev server always logs, so no spec should fail on them.
 * Against the hermetic dev server the analytics URL and secret are empty, so PageViewTracker
 * never configures telemetry and every page view logs the first line. A deployed site has both
 * set; it is dev noise, not a site fault. Exact patterns only: anything else the page logs still fails the test.
 */
export const TELEMETRY_UNSET =
  /^Telemetry config is not set\. Call setTelemetryConfig\(\) at app initialization\.$/;

/** Logged on client-side link navigation. */
export const VIEW_TRANSITION_ABORTED =
  /^Transition was aborted because of invalid state\. ViewTransition opt-in disabled$/;

/** Spread into `allowConsole(...PORTFOLIO_CONSOLE_NOISE, ...)`. */
export const PORTFOLIO_CONSOLE_NOISE: RegExp[] = [
  TELEMETRY_UNSET,
  VIEW_TRANSITION_ABORTED,
];
