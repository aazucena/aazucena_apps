export { baseConfig } from './base';
export { createPlaywrightConfig, type CreatePlaywrightConfigOptions } from './factory';
export { test, expect, type Fixtures } from './fixtures';
export {
  isLocalUrl,
  mockRoute,
  mockJson,
  unexpectedFailures,
  expectFailures,
  type RouteHandler,
  type ExpectedFailure,
  type SeenFailure,
} from './network';
export { DEV_NOISE, isAllowedConsole, allowConsole } from './errors';
export { createAxe, type AxeFixture, type AxeCheckOptions } from './axe';
export {
  useMedia,
  setViewport,
  viewportOptions,
  type MediaOptions,
  type ViewportOptions,
} from './media';
export { E2E_ADMIN_PASSWORD, E2E_ADMIN_SECRET, sessionCookie, type AuthFixture } from './auth';
