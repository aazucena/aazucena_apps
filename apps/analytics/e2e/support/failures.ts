import { expectFailures } from '@aazucena/config/playwright';

/**
 * Failed responses the dashboard produces by design under E2E, listed by URL so
 * a failure anywhere else still fails the test.
 */

/** Behind the login overlay the shell still polls its authed APIs, and /api/auth refuses a wrong password. */
const UNAUTHENTICATED = [
  {
    url: /\/api\/(forms|realtime\/token|stats\/(summary|trends|logs|sentinel|traffic|trajectories))(\?|$)/,
    status: 401,
  },
];

/** ClickHouse and Strapi are unreachable, so the routes that read them answer 500. */
const BACKENDS_DOWN = [
  { url: /\/api\/(forms|stats\/(summary|trends|logs|sentinel))(\?|$)/, status: 500 },
];

export const loggedOutFailures = expectFailures(...UNAUTHENTICATED);
export const wrongPasswordFailures = expectFailures(...UNAUTHENTICATED, {
  url: /\/api\/auth$/,
  status: 401,
});
export const loggedInFailures = expectFailures(...BACKENDS_DOWN);
/** The right-password test is logged out until it submits, then logged in. */
export const loginFlowFailures = expectFailures(...UNAUTHENTICATED, ...BACKENDS_DOWN);
export const statusPageFailures = expectFailures(...UNAUTHENTICATED, {
  url: /\/api\/health\/public$/,
  status: 500,
});
/** The trajectories page also asks for a schema route that does not exist. */
const BRAIN_SCHEMA_MISSING = { url: /\/api\/brain\/schema$/, status: 404 };
export const routesFailures = expectFailures(...UNAUTHENTICATED, BRAIN_SCHEMA_MISSING);
/**
 * Logged in on the trajectories page only: it also reads the trajectories stats route (500 without
 * ClickHouse) and the missing brain schema route. The session cookie is set before navigation, so a
 * 401 is not expected here and would still fail the test.
 */
export const trajectoriesFailures = expectFailures(
  ...BACKENDS_DOWN,
  { url: /\/api\/stats\/trajectories(\?|$)/, status: 500 },
  BRAIN_SCHEMA_MISSING,
);
