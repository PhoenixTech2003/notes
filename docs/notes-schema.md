# Notes data flow

Convex is the source of truth. Better Auth owns users and sessions; application
ownership uses the authenticated component user's ID, never an ID supplied by a caller.

- `folders`: owner, parent, name, update timestamp, and deletion state. Nesting is limited to 32 levels.
- `notes`: owner, folder, title, short excerpt, update timestamp, and revision. List reads never load note bodies.
- `noteContents`: one HTML body and indexed search text per note.
- `attachments`: note-to-storage references. Image bytes live in Convex storage rather than base64 HTML.

Every query and mutation verifies ownership and the ancestor chain. Creating inside
an inaccessible or deleting folder is rejected. Folder deletion hides the subtree
immediately and removes its folders, bodies, and attachments in bounded scheduled jobs.
Images are uploaded through an authenticated action; only an internal mutation can attach stored files.

## Rendering and caching

Next.js Cache Components is enabled. Authenticated server reads use `use cache: private`
with 30-second client staleness and a per-user workspace tag. Session data and bearer
tokens are excluded from shared server cache keys. Server actions invalidate the tag
after successful writes. Runtime authentication is behind Suspense boundaries.

Home loads at most 10 recent records of each kind and returns the newest 10 visible
items. Folder pages load 30 child folders and 30 note summaries at a time, using
independent cursors parsed by nuqs. Search is indexed on the server and returns at
most 20 matches of each kind. Search typing is debounced and refreshes server results.
The sidebar subscribes only to root folders and the folder and note summaries in expanded branches, with pagination. The command palette loads recent items when opened and debounces server searches, displaying matches directly in the dialog.

Only an opened note loads its HTML. Saves are debounced, serialized, and guarded by
an expected revision to reject concurrent overwrites. Save failures remain visible
and pause automatic retries. The Save button retries explicitly. In-app links wait
for pending saves; browser unload warns while writes remain pending.

HTML content is limited to 350 KB; images use separate storage with a 5 MB limit.
The editor parses stored HTML through its configured Tiptap schema.

## Verification

Run `pnpm exec vitest run`, `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm build`.
The Convex tests register the real Better Auth component with two separate users and
exercise persistence, indexed search, isolation, independent pagination, revision
conflicts, recursive deletion, image storage, and attachment cleanup.
