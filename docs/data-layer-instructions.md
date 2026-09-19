# Convex data layer instructions

Apply these rules when creating, changing, or reviewing backend queries and mutations. Convex is the application's backend. Keep these shared rules here; `AGENTS.md` points to this file.

## Organize functions by page

- Put queries and mutations used by one page in a corresponding folder directly under `convex/`.
- Keep queries in `convex/<page-name>/queries.ts` and mutations in `convex/<page-name>/mutations.ts`. For example, the dashboard uses `convex/dashboard/queries.ts` and `convex/dashboard/mutations.ts`.
- Use descriptive kebab-case page folder names. For nested or dynamic routes, use a meaningful flat name such as `project-settings` or `project-details`.
- Put queries and mutations used on more than one page in `convex/global/queries.ts` and `convex/global/mutations.ts`.
- When a page-specific function becomes shared across pages, move it to the appropriate file in `convex/global/` and update its callers. Remove the old copy; do not duplicate functions across page folders.

Example placement (illustrative, not a request to create these features):

```text
convex/
  dashboard/
    queries.ts
    mutations.ts
  project-details/
    queries.ts
    mutations.ts
  global/
    queries.ts
    mutations.ts
```

## Local-first workspace data

- Folders and notes are local-first. The browser reads and writes Legend State replicas in `src/state/`, which persist to IndexedDB and sync through `convex/global/`: `syncHead`, `syncFolders`, `syncNotes`, `syncFolderWrite` and `syncNoteWrite`. Do not add page queries that read folders or notes; derive views from the replicas instead.
- Metadata writes send only explicitly edited fields, backed by persisted field intents in `src/state/workspace.ts`. `syncReceipts` deduplicates retries even after later operations have succeeded. Every visible metadata change must bump `updatedAt`, because replicas pull rows changed since their last sync.
- Note bodies belong to Automerge, not Legend metadata writes. `src/state/note-document.ts` persists editor history in IndexedDB and syncs immutable changes through `convex/note/`. Derived HTML/excerpts/search text are published only for the matching server content sequence. Preserve the original HTML seed and saved drafts when upgrading existing notes.
- Delete by tombstoning (`deleting` on folders, `deleted` on notes), never by removing the row; otherwise other devices miss the deletion and delayed writes can resurrect it.
- Keep online-only features (auth, image uploads) as regular Convex functions.

## Before implementing or reviewing backend changes

- Read `convex/_generated/ai/guidelines.md` before working on Convex code, as required by `AGENTS.md`.
- Check page-specific and global folders for existing functions before adding new ones.
- Follow the [filtering and search parameter instructions](search-params-instructions.md) when queries consume URL filters. Apply data filtering in Convex.
- Verify function placement, updated callers, and relevant project checks for code changes. Documentation-only edits require link and consistency checks.
