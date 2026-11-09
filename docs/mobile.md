# Phone app

`apps/mobile` is an Expo (SDK 58, Expo Router) app for Android and iOS.

| Area | How it works |
| --- | --- |
| Sign-in | Like the desktop app: the web app approves the phone on `/connect/desktop?app=mobile` and hands a one-time token back on `notes://auth`. The session is kept as a bearer token in SecureStore; Convex gets short-lived JWTs from `/api/auth/convex/token`. The token is the browser's own session, so signing out on the phone only forgets it there; ending it on the server would sign the browser out too. The connect page re-checks the session with the server first, since a cached cookie can outlive it. |
| Folders and notes | The web app's Legend State replica (`src/state/workspace.ts`) runs unchanged: field intents, tombstones and retried writes. On the phone it persists to JSON files (`src/lib/file-persist.ts`) instead of IndexedDB and localStorage; `metro.config.js` swaps in `src/lib/legend-config.ts` and `legend-local-storage.ts`. |
| Rich-text notes | `src/components/note-editor.tsx` is a DOM component (`"use dom"`) running the web app's `editorExtensions` and Automerge binding, so a note's history merges with the web's. Each note's Automerge document is saved on the phone (`src/lib/note-documents.ts`); native code moves binary changes over the bridge as base64. |
| Brainstorming notes | Native task list over the shared `@/lib/templates/brainstorming` helpers; tasks can be sent to To-do. Tapping a task opens `src/app/task.tsx`, a sheet for its title, notes, due date and time, priority and subtasks; dates use the app's own calendar (`src/components/date-picker.tsx`), not the native picker. Reminders and repeats are edited on the web. |
| PDF forms | Open on the web. |

The screens follow the To-do mobile app's design (`../todo/apps/mobile`): a
large serif title that collapses into the top bar, a floating tab dock (Recent,
Folders, Search), card rows with a ⋯ menu, form sheets for naming and the
account, and the app's own dialogs and toasts. Colours are the web app's
palette (`src/lib/theme.ts`, from `src/app/globals.css`); type is Instrument
Sans with Literata for titles.

`~/` imports the app's own `src/`; `@/` imports the web app's `src/` and
`@convex/` the backend, as in `apps/mobile/tsconfig.json`. `metro.config.js`
swaps in Automerge's base64 build, as the desktop app's Vite config does.

The phone is offline-first like the web app. It opens from its own copy,
signed in, with or without a connection; edits to folders, notes, brainstorm
tasks and note text are kept on the phone and sync once Convex reconnects.
Only the first launch after signing in needs a connection. Signing out deletes
the phone's copy.

Packages with a React peer (`react`, `convex`, `@legendapp/state`) are
installed once per React version, and the web app uses a different React from
the phone. `metro.config.js` and `tsconfig.json` point the web app's code at
the phone's copies so there is one Legend and one Convex at runtime.
Legend also ships CommonJS and ESM builds, and Metro picks one per import
site; `metro.config.js` always resolves the ESM build, since two Legend cores
leave the replica unable to sync.

Legend changes records in place, and the React Compiler memoizes screens by
identity, so `src/lib/workspace.tsx` hands screens a snapshot in which only
records that changed get new objects; otherwise pulled edits show only after
a remount.

A cloud in every screen's header shows sync: synced, syncing, offline or
needing attention. It opens the account sheet, which explains the state and
offers to retry.

## Running

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local`, then
`pnpm mobile`. EAS builds (`eas build` in `apps/mobile`) use the production
deployment set in `eas.json`.

## Over-the-air updates

Builds take updates from their channel (`preview` or `production`) with
`expo-updates`; the runtime version is the native fingerprint, so an update
only reaches builds with matching native code. Ship JavaScript changes from
`apps/mobile` with `pnpm update:preview` or `pnpm update:production`. Those
scripts set the production Convex and web URLs, because `eas update` does not
read the build profiles' `env` and would otherwise bundle `.env.local`.
