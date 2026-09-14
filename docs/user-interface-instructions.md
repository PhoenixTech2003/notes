# User Interface implementation instructions

Apply these rules when creating, changing, or reviewing this applications UI.
Keep these shared rules here; `AGENTS.md` and `CLAUDE.md` point to this file.

## 1. Build with the installed shadcn components

- Inspect `src/components/ui/` before implementing UI. Always use the installed shadcn components for the controls and patterns they support.
- Read the relevant component's implementation and props before using it; do not assume an API from memory or external examples.
- Compose existing primitives into dashboard components. Do not recreate an installed button, dialog, input, table, or other supported control with custom markup or another UI library.
- Use semantic HTML for ordinary content and layout. If no installed primitive covers a requirement, implement only the missing behavior while reusing applicable existing primitives.
- Keep `src/components/ui/` for UI primitives, not page-specific content or business logic. Follow the existing theme and styling conventions.

## 2. Place components by where they are used

Here, "global" means directly inside the app root's `src/app/_components/` folder; do not create a separate `global/` or `shared/` folder.

| Component use | Location |
| --- | --- |
| Installed shadcn primitive | `src/components/ui/<component>.tsx` |
| Application component reused across multiple pages | `src/app/_components/<component>.tsx` |
| Page component and its page-specific UI | `src/app/<route>/_components/<component>.tsx` |

- Place each route-specific component inside an `_components/` folder in the same route directory as its `page.tsx`, including the page component and its child components.
- Follow the Next.js private folder convention: the leading `_` excludes `_components/` and all its subfolders from routing.
- Use descriptive kebab-case file and folder names and PascalCase component names.
- For nested and dynamic routes, colocate `_components/` within the actual route directory, for example `src/app/projects/[projectId]/settings/_components/`.
- When a page-specific component becomes shared across pages, move it to `src/app/_components/` and update its imports. Remove the old copy.

Example placement (illustrative, not a request to create these features):

```text
src/
  app/
    _components/
      page-header.tsx
    dashboard/
      page.tsx
      _components/
        dashboard-page.tsx
        planting-summary.tsx
    projects/[projectId]/settings/
      page.tsx
      _components/
        project-settings-page.tsx
        project-settings-form.tsx
  components/
    ui/button.tsx
```

## 3. Give each component one UI responsibility

- Build the smallest component that fully serves its intended purpose. Do not add unrelated controls, speculative options, or unused features.
- A page component composes the page; its child components handle distinct sections or interactions. Extract a child when it has a clear responsibility, meaningful complexity, or actual reuse.
- Do not split trivial markup into components solely to reduce line counts. Avoid wrappers that add no meaningful responsibility.
- Keep props explicit and limited to the component's needs. Keep state close to the UI that owns it; keep non-UI business logic out of presentation components.

## 4. Reuse where the requirement is shared

- Search existing application components before creating a new one.
- Reuse or extract a component when multiple callers need the same UI responsibility and behavior. Pass differences through a small, clear props interface or composition.
- Do not duplicate an existing component with minor text or data changes.
- Do not force unrelated UI into one configurable component or build abstractions for hypothetical future pages. Keep a component page-specific until cross-page reuse is needed.

## 5. Keep `page.tsx` a minimal route shell

- Prefer a default export that renders a single page component imported from the same route's `./_components/` folder.
- Put page layout, sections, and interactive UI in that page component and its focused children, not in `src/app/**/page.tsx`.
- Keep only necessary route-level concerns in `page.tsx`, such as metadata, route inputs, and server-side orchestration. Pass the resulting data to the page component.
- Keep server/client boundaries intentional. Add `"use client"` only where client behavior is needed; do not make the route shell a client component merely to render an interactive child.
- Read the relevant installed Next.js guide in `node_modules/next/dist/docs/` before implementing route or framework behavior, as required by `AGENTS.md`.

Preferred shell in `src/app/dashboard/page.tsx`:

```tsx
import { DashboardPage } from "./_components/dashboard-page";

export default function Page() {
  return <DashboardPage />;
}
```

## 6. Use nuqs for filters and search parameters

- Follow the [filtering and search parameter instructions](search-params-instructions.md) for URL state, shared parsers, and update behavior.
- Filter controls may use Client Components, while affected data should be loaded and filtered on the server. Keep the page shell a Server Component and use `shallow: false` for changes that affect server results.

## Before finishing a UI change

- Confirm the implementation uses applicable installed shadcn primitives.
- Check component placement in route-local `_components/` folders or `src/app/_components/` for global application components, focused responsibilities, and existing reuse opportunities.
- Confirm each changed `page.tsx` remains a minimal route shell.
- Run the relevant project checks for code changes (`pnpm lint` and `pnpm exec tsc --noEmit`), plus a build when route or framework changes warrant it. Verify affected UI and interactions when a runnable preview is available.
- Report what changed, what was checked, and any checks that could not run.
