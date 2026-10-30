# Desktop app

`apps/desktop` is an Electron app (electron-vite) that runs the web app's pages,
the same way the Money desktop app does. Its renderer aliases `@` to the root
`src/` and swaps out the few Next.js-only modules:

| Web module | Desktop replacement |
| --- | --- |
| `@/state/navigation` | `src/renderer/navigation.tsx` (plain `history.pushState`) |
| `@/env/client` | `src/renderer/env.ts` (`VITE_*` variables) |
| `@/lib/auth-client` | `src/renderer/auth-client.ts` (Convex site as base URL) |
| `next/image`, `next/dynamic` | `src/renderer/shims/` |

So page code imports navigation from `@/state/navigation`, never
`next/navigation` or `next/link` directly.

Production serves the renderer from `app://notes`, so real paths such as
`/notes/:id` work. The main process answers `/api/images/:id` (a Next.js route
on the web) by asking Convex with the desktop session.

## Signing in

The desktop app opens `/connect/desktop` on the web app with a localhost port.
Approving there hands it a one-time token (Better Auth `oneTimeToken`), which
the main process exchanges for a session kept as a bearer token, encrypted with
the OS keychain. The renderer only gets short-lived Convex JWTs over IPC.

## Running

Copy `apps/desktop/.env.example` to `apps/desktop/.env` (and
`.env.prod.local` for production), then:

```sh
pnpm desktop            # dev, against the dev deployment
pnpm desktop:prod       # dev window, production deployment
pnpm --filter @notes/desktop package   # installers in apps/desktop/dist
```

## Vercel

`vercel.json` deploys only the Next.js app (the `web` service). Its install
skips the desktop workspace, its build deploys Convex first, and it skips a
deployment when only `apps/desktop`, `docs` or Markdown files changed.
