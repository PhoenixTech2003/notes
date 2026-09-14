# Project instructions

Before implementing or reviewing dashboard changes, read and follow
[user interface implementation instructions](docs/user-interface-instructions.md).
That file is the shared source of truth for component structure and UI implementation.


Before implementing or reviewing filtering or URL search parameter changes, read and follow
[Filtering and search parameter instructions](docs/search-params-instructions.md).
Use nuqs for URL state and prioritize server-side loading of filtered data.

Before implementing or reviewing backend queries or mutations, read and follow
[Convex data layer instructions](docs/data-layer-instructions.md).
Organize page-specific functions in `convex/<page-name>/` and shared functions in `convex/global/`, using `queries.ts` and `mutations.ts`.



<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
