import { Redirect, usePathname } from 'expo-router';
import { useSession } from '../lib/hooks';
import { Loading } from './ui';

/** Account screens: wait for the session check, then send signed-out users to sign in (and back). */
export function RequireAuth({ children }) {
  const { isReady, isSignedIn, token, user } = useSession();
  const pathname = usePathname();
  if (!isReady || (token && !user)) return <Loading />;
  if (!isSignedIn) return <Redirect href={`/login?next=${encodeURIComponent(pathname)}`} />;
  return children;
}
