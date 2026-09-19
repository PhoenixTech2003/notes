# Notes data flow

Better Auth owns users and sessions. Application ownership uses the authenticated
component user's ID, never an ID supplied by a caller. Convex enforces ownership,
folder ancestry, nesting limits and deletion rules.

## Workspace metadata

Legend State persists folders and note metadata in IndexedDB and pulls changed
records through `convex/global/`. Metadata actions persist explicit field intents
before changing the replica. A rename writes only the name or title; a move writes
only the parent or folder. Independent changes therefore survive concurrent sync.
Competing changes to the same field use the last accepted operation. Durable
`syncReceipts` prevent delayed retries from replaying an older operation.

Folders and notes retain deletion tombstones so delayed writes cannot resurrect
removed items. Bodies, editor changes and attachments are cleaned up in bounded
scheduled jobs. Image uploads remain online-only, with a 5 MB limit.

## Editor content

`src/state/note-document.ts` owns an Automerge document per note, persisted through
Automerge Repo's IndexedDB adapter. The Tiptap binding records rich-text operations;
Legend never writes a complete editor body back over another device's version.
`noteChanges` stores immutable binary changes, deduplicated by a server-computed
hash and read in bounded sequence batches. Repeated submissions after a timeout
are safe. Documents opened in the workspace keep syncing when navigating away.

Existing HTML seeds a deterministic initial history. `noteContents.initialContent`
preserves that seed when derived HTML is first published. Saved HTML drafts are
imported as edits and are cleared only after the Automerge history is persisted
locally. Block images, horizontal rules and video blocks must be represented as
blocks; only inline atoms use the Automerge embed mapping.

`noteContents.content`, search text and excerpts are derived views, updated only
when their sequence matches the current editor history. The projection is limited
to 350 KB. Editor changes persist locally with autosave disabled; Save publishes
pending changes. Network failures retry, while permission, deletion and validation
failures remain visible.

## Verification

Run `pnpm exec vitest run`, `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm build`.
Tests cover metadata retries, independent field changes, ownership, tombstones,
offline editor merging, lost acknowledgements, reopening, manual Save, rich-text
schema round trips and opening/editing existing HTML in the actual Tiptap editor.
