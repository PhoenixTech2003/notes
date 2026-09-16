# Filtering and search parameter instructions

Apply these rules when creating, changing, or reviewing filters, search, sorting, pagination, or other URL search parameter state. Keep these shared rules here; the agent, dashboard, and data layer instructions link to this file.

## 1. Use nuqs for URL state

- Use the installed `nuqs` package for reading, updating, parsing, and serializing application search parameters. Do not build parallel URL synchronization with router calls, the History API, or effects.
- Treat the URL as the source of truth for applied filters so views can be bookmarked, shared, and restored on reload. Local state is appropriate for transient UI and unsubmitted drafts, such as a form with an Apply button.
- Reuse the root layout's `NuqsAdapter` from `nuqs/adapters/next/app`; do not add per-filter adapters. See the [adapter documentation](https://nuqs.dev/docs/adapters).

## 2. Share typed parameter definitions

- Keep page-specific definitions in `src/lib/search-params/<page-name>.ts`, matching the flat page names used by data folders. Keep this module free of database imports and client-only dependencies.
- Define parsers and defaults once, importing shared parsers from `nuqs/server` so both server code and client hooks can consume them. Reuse the definition with `useQueryState` or `useQueryStates` on the client.
- Prefer [built-in parsers](https://nuqs.dev/docs/parsers/built-in), including literal parsers for allowed sort values and array parsers for multi-select filters. Choose defaults explicitly; absent or unparseable values normally resolve to the default or `null`.
- Derive types with `inferParserType` and generate filtered links with `createSerializer` instead of maintaining duplicate types or manually assembling query strings. Share any `urlKeys` mapping across consumers. See [utilities](https://nuqs.dev/docs/utilities).

## 3. Prioritize server-side filtered data

> Exception: workspace folders and notes are local-first (see [data layer rules](data-layer-instructions.md#local-first-workspace-data)). Filter and search them from the local replicas with shallow URL updates; the rules below apply to server-only data.

- Filter controls may be focused Client Components. Keep the route shell and data loading on the server; an interactive control does not require moving the results' data access into client code.
- Use `createLoader` from `nuqs/server` to parse the page's asynchronous `searchParams` before querying. Pass typed values as arguments to the relevant Convex query in `convex/<page-name>/queries.ts` or `convex/global/queries.ts` and follow the [data layer rules](data-layer-instructions.md).
- Prefer applying search, filtering, sorting, pagination, and aggregate calculations in database queries. Do not fetch an entire dataset into the browser just to filter it. Lists, counts, and summaries affected by a filter must use the same validated criteria.
- Use `createSearchParamsCache` only when nested Server Components need the parsed values without prop drilling. Await its `parse(searchParams)` before descendants call `get` or `all`. This cache lasts for one render; it is not a database result cache.
- Parsing does not enforce domain constraints. Validate bounds, date ranges, and other business rules with the installed Zod library or a custom parser before querying. Use strict parsing only when invalid input should produce a handled error.

See [nuqs server-side usage](https://nuqs.dev/docs/server-side).

## 4. Make filter changes refresh server results

- Set `shallow: false` explicitly for parameters affecting server data. Nuqs defaults to client-only URL updates; those do not refresh server results. Reserve shallow updates for state with no server data dependency.
- Use `useQueryStates` to update related values together. Reset pagination to its initial value in the same update when search, filters, or sorting changes. Clear only the relevant keys, preserving unrelated parameters. See [multiple parameter updates](https://nuqs.dev/docs/batching).
- For server-backed text search, use `limitUrlUpdates: debounce(...)` to control request frequency while input state stays responsive. Use the current `limitUrlUpdates` API, not deprecated `throttleMs`. Allow clear or submit actions to bypass a configured debounce with `defaultRateLimit`.
- Pass React's `startTransition` into nuqs options when showing pending server results. It does not implicitly enable `shallow: false`.
- Keep history replacement for typing and routine filter edits. Use `history: "push"` only for intentional navigation steps. Preserve scroll unless the interaction requires otherwise.
- Keep `clearOnDefault` enabled unless explicit defaults must remain in links. Setting a value to `null` removes its key and restores any parser default.

See [nuqs options](https://nuqs.dev/docs/options).

## Before finishing a filtering change

- Verify initial URL loading, reloads, filter changes, clearing, invalid input, empty results, pagination reset, and Back/Forward behavior. Confirm server results and affected totals match the applied URL state.
- Keep Client Component boundaries narrow and add Suspense boundaries where required by the installed Next.js guides, including for prerendered routes using search parameter hooks.
- For component or hook tests, use the [nuqs testing adapter](https://nuqs.dev/docs/testing). Verify server refreshes in an integration check; an adapter test alone does not prove database results update.
- Run the relevant checks from the dashboard and data layer instructions for code changes. Documentation-only edits require link and consistency checks, not an application build.
