# Phone app

`apps/mobile` is an Expo (SDK 58, Expo Router) app for Android and iOS.

| Area | How it works |
| --- | --- |
| Sign-in | Like the desktop app: the web app approves the phone on `/connect/desktop?app=mobile` and hands a one-time token back on `notes://auth`. The session is kept as a bearer token in SecureStore; Convex gets short-lived JWTs from `/api/auth/convex/token`. |
| Folders and notes | Pulled with `api.global.queries.syncFolders`/`syncNotes` whenever `syncHead` moves, and written with `syncFolderWrite`/`syncNoteWrite`, the same idempotent writes the web replica uses. |
| Rich-text notes | `src/components/note-editor.tsx` is a DOM component (`"use dom"`) running the web app's `editorExtensions` and Automerge binding, so a note's history merges with the web's. Native code moves the binary changes over the bridge as base64. |
| Brainstorming notes | Native task list over the shared `@/lib/templates/brainstorming` helpers; tasks can be sent to To-do. |
| PDF forms | Open on the web. |

`~/` imports the app's own `src/`; `@/` imports the web app's `src/` and
`@convex/` the backend, as in `apps/mobile/tsconfig.json`. `metro.config.js`
swaps in Automerge's base64 build, as the desktop app's Vite config does.

Unlike the web app, the phone keeps no offline replica: it needs a connection,
and editor changes still unsent when a note is closed are retried only while it
stays open.

## Running

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local`, then
`pnpm mobile`. EAS builds (`eas build` in `apps/mobile`) use the production
deployment set in `eas.json`.
