# Authentication

The app uses Better Auth with the official `@convex-dev/better-auth` Convex
component and Google as its only sign-in provider. The package component owns
the authentication schema; custom auth tables and a separate application users
table are unnecessary.

The integration follows the [Better Auth Convex guide](https://better-auth.com/docs/integrations/convex)
and the component's [Next.js guide](https://labs.convex.dev/better-auth/framework-guides/next).
Better Auth is pinned to the guide's `1.6.15` version; `1.6.31` produced an
incompatible session type in `ConvexBetterAuthProvider` during verification.

## Configuration

The local Next.js `.env` needs:

```dotenv
CONVEX_DEPLOYMENT=dev:polite-dodo-177
NEXT_PUBLIC_CONVEX_URL=https://polite-dodo-177.convex.cloud
NEXT_PUBLIC_CONVEX_SITE_URL=https://polite-dodo-177.convex.site
```

Configure these variables on the **Convex deployment**, not in the browser or
Next.js environment:

| Variable | Value |
| --- | --- |
| `SITE_URL` | `http://localhost:3000` for development; the app origin for production |
| `BETTER_AUTH_SECRET` | A cryptographically random secret of at least 32 characters |
| `GOOGLE_CLIENT_ID` | Google OAuth web application client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth web application client secret |

Create a Google OAuth **Web application** client. Its authorized JavaScript origin
is `http://localhost:3000` and its authorized redirect URI is
`http://localhost:3000/api/auth/callback/google`. Add your Google account as a test
user if the consent screen is in testing mode. Use the app's HTTPS origin for
production, with the same `/api/auth/callback/google` path.

After setting the variables, run `pnpm exec convex dev --once` to deploy the
integration to the configured development deployment and `pnpm dev` for Next.js.

## Integration points

- `convex/convex.config.ts` mounts the component and declares typed environment variables.
- `convex/auth.ts` configures Google and the Convex adapter/JWT plugin.
- `convex/auth.config.ts` enables Convex to verify Better Auth tokens.
- `convex/http.ts` serves authentication endpoints on Convex.
- `src/app/api/auth/[...all]/route.ts` proxies same-origin auth requests to Convex.
- `src/lib/auth-client.ts` exposes the browser client. Start sign-in with
  `authClient.signIn.social({ provider: "google", callbackURL: "/" })` and end
  a session with `authClient.signOut()`.
- `src/lib/auth-server.ts` exposes authenticated server helpers.
- The root layout passes the initial token into `ConvexBetterAuthProvider`.
- `api.global.queries.getCurrentUser` returns the current user's public profile
  or `null`. It does not expose accounts, tokens, or session documents.

Every future folder/note query and mutation must obtain the current user through
`authComponent.getAuthUser(ctx)` and check `ownerId === user._id`. A client-side
route guard alone does not authorize database access.

## Verify Google sign-in

Once Google credentials are configured, initiate sign-in from the auth client,
complete consent, and confirm the callback returns to the app. Verify that
`getCurrentUser` returns the signed-in profile and returns `null` after sign-out.
An OAuth round trip requires real Google credentials and user interaction.
