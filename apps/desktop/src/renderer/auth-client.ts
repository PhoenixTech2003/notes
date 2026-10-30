import { convexClient } from '@convex-dev/better-auth/client/plugins'
import { oneTimeTokenClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'

/**
 * The desktop app's version of the web app's `@/lib/auth-client`. Pages served
 * from app://notes have no http origin to default to, so point it at Convex.
 * Desktop sign-in itself goes through the main process (see ./auth.ts).
 */
export const authClient = createAuthClient({
  baseURL: `${import.meta.env.VITE_CONVEX_SITE_URL}/api/auth`,
  plugins: [convexClient(), oneTimeTokenClient()],
})
