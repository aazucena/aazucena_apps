import { cookies } from 'next/headers';
import dynamic from 'next/dynamic';
import { SESSION_COOKIE, isValidSession } from '@/lib/session';
import { SessionExpiryDialog } from './SessionExpiryDialog';

// Lazy-load the overlay — only downloaded and compiled by the client
// when actually needed (unauthenticated). Authenticated sessions pay zero cost.
const LoginOverlay = dynamic(() =>
  import('./LoginOverlay').then((m) => ({ default: m.LoginOverlay })),
);

/**
 * Server component — reads the session cookie and renders the login overlay
 * when the user is not authenticated. Rendered at the layout level so the
 * app shell is always present behind it.
 */
export async function AuthGate() {
  const cookieStore = await cookies();
  const session = cookieStore.get(SESSION_COOKIE)?.value;

  if (isValidSession(session)) return <SessionExpiryDialog />;
  return <LoginOverlay />;
}
