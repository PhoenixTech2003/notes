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

## Templates

A template is a printed form: its original PDF, a rendered image per page and a
map of its editable spots in PDF points (`src/lib/templates/`). Choosing one
creates an ordinary note carrying `templateKey`, so it inherits listing,
renaming, moving, deletion and tombstones unchanged. The note opens the page
images with inputs positioned over the printed boxes and lines, and
"Download PDF" writes the answers onto the original with pdf-lib at the same
coordinates.

Built-in templates ship with the app. Users can also upload their own PDF on
the Templates page (`/templates`): the browser renders each page with pdf.js,
the PDF and page images go to Convex file storage, and the `uploadedTemplates`
table holds the name, description, page size and field map, which the editor
at `/templates/<id>` draws and saves. Notes made from an upload carry
`templateKey: "upload:<id>"` and load the template online. PDFs with mixed
page sizes or rotated or cropped pages are refused, since answers would be
written in the wrong place. Deleting an upload removes its files; notes made
from it keep their answers but can no longer open.

Answers live in `notes.templateValues` and sync as metadata, not as editor
content, so a template note never opens an Automerge document. Each answered
field is its own persisted intent, and Convex merges per field: two devices
filling different fields of one form both keep their answers, while competing
answers to the same field resolve to the last accepted write. An empty value
clears its field. Answers feed the note's excerpt and search text.

Keys of the form `field:setting` hold layout choices rather than answers, such
as `surname:cells` when a box row is widened (up to twice its printed boxes;
narrower boxes are redrawn over the printed ones). Signatures are typed text or
a drawn/uploaded PNG stored as a data URL. Settings and images are kept out of
search text, and a form's stored values are capped at 600 KB.

## Diagrams

A diagram is a note with `templateKey: "diagram"`: an Excalidraw canvas
(`diagram-page.tsx`) whose built-in Mermaid dialog turns flowchart, sequence,
class, state and entity-relationship code into editable shapes. Like a form, it
never opens an Automerge document. The scene lives in `templateValues`
(`src/lib/templates/diagram.ts`): `el:<id>` holds one Excalidraw element as
JSON, `file:<id>` an image, and `text` the words on the canvas, which is the
only key search and excerpts read. One key per element means two devices
editing different shapes both keep their changes; the same shape resolves to
the last accepted write. `diagram-sync.ts` saves changed elements half a second
after an edit and draws in elements changed elsewhere, unless this device has
an unsaved edit to the same element.

Template values hold at most 1024 keys and 600 KB, so a diagram stops saving,
with a message, past 1000 elements and images or 500 KB. Excalidraw's fonts are
served from `public/excalidraw/fonts` (copied from the package, without the
13 MB CJK font, which still loads from Excalidraw's CDN on the web).

Agents draw through the MCP tools `draw_diagram`, `update_diagram_elements` and
`delete_diagram_elements` (`convex/global/agent_diagram.ts`). Shapes, text and
arrows are written as complete elements, with estimated text sizes and a
`customData.agent` mark; the next device to open the diagram measures the text,
centres labels and clears the mark. Convex cannot run Mermaid, so Mermaid code
waits under `mermaid:<id>` until a device draws it, giving its elements ids
derived from that key so two devices drawing at once agree. Code that fails to
parse is reported back to the agent under `error:<id>`.

Agents can also place `"html"` elements: whole web pages for UI mockups. They
are stored as Excalidraw `iframe` elements with the page in
`customData.generationData` (`pageHtml` and `pageData` in
`src/lib/templates/diagram.ts`), which Excalidraw renders in a sandboxed frame
with scripts allowed but not the app's origin. Selecting one shows an "HTML"
download button on the canvas, and the folder zip saves each page as an
`.html` file next to the diagram's SVG, which only outlines them.

## Downloading a folder

"Download as zip" in a folder's menu (`src/lib/folder-zip.ts`) zips the folder
and its subfolders in the browser: notes as PDFs, forms as their filled-in PDF,
brainstorming notes as Markdown checklists and diagrams as SVGs that Excalidraw
can reopen. Note bodies come from `noteBodies` as last synced, so it needs a
connection and leaves out edits not yet saved.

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
