import * as A from "@automerge/automerge";
import { Extension } from "@tiptap/core";
import { DOMParser, DOMSerializer, Schema } from "@tiptap/pm/model";
import { SchemaAdapter, pmNodeToSpans, pmDocFromSpans, type MappedSchemaSpec } from "@automerge/prosemirror";
import type { DocHandle } from "@automerge/automerge-repo";
import { automergeSyncPlugin, loadNote, type SyncHandle } from "./automerge-sync";

export type NoteDocument = { body: string };

/** Map every installed editor node/mark, including its attributes. */
export function editorAdapter(schema: Schema) {
  const spec: MappedSchemaSpec = { nodes: {}, marks: {} };
  schema.spec.nodes.forEach((name, node) => {
    spec.nodes[name] = { ...node };
    if (name !== "doc" && name !== "text") {
      spec.nodes[name].automerge = {
        block: name,
        // Only inline atoms belong inside the current text block. Block
        // images/rules must close the preceding paragraph first.
        isEmbed: schema.nodes[name].isLeaf && schema.nodes[name].isInline,
        attrParsers: {
          fromProsemirror: node => Object.fromEntries(Object.entries(node.attrs)
            .filter(([key]) => !["isAmgBlock", "unknownAttrs", "unknownBlock"].includes(key))
            .map(([key, value]) => [key, typeof value === "string" ? new A.ImmutableString(value) : value])),
          fromAutomerge: block => Object.fromEntries(Object.entries(block.attrs)
            .map(([key, value]) => [key, A.isImmutableString(value) ? value.toString() : value])),
        },
      };
    }
  });
  schema.spec.marks.forEach((name, mark) => {
    spec.marks![name] = { ...mark, automerge: {
      markName: name,
      parsers: {
        fromProsemirror: mark => JSON.stringify(mark.attrs),
        fromAutomerge: value => typeof value === "string" ? JSON.parse(value) : {},
      },
    } };
  });
  spec.nodes.unknownBlock = {
    group: "block", content: "block+", automerge: { unknownBlock: true },
    toDOM: () => ["div", { "data-unknown-block": "true" }, 0],
  };
  const adapter = new SchemaAdapter(spec);
  // Containers need explicit block markers: implicit table rows otherwise
  // collapse together, and list/container attributes can disappear.
  let nodes = adapter.schema.spec.nodes;
  nodes.forEach((name, node) => {
    if (name !== "doc" && name !== "text") nodes = nodes.update(name, {
      ...node, attrs: { ...node.attrs, isAmgBlock: { default: true } },
    });
  });
  const mapped = new Schema({ nodes, marks: adapter.schema.spec.marks });
  adapter.schema = mapped;
  adapter.nodeMappings = adapter.nodeMappings.map(mapping => ({ ...mapping,
    content: mapped.nodes[mapping.content.name], outer: mapping.outer ? mapped.nodes[mapping.outer.name] : null,
  }));
  adapter.markMappings = adapter.markMappings.map(mapping => ({ ...mapping, prosemirrorMark: mapped.marks[mapping.prosemirrorMark.name] }));
  adapter.unknownBlock = mapped.nodes.unknownBlock;
  adapter.unknownLeaf = mapped.nodes.unknownLeaf;
  adapter.unknownMark = mapped.marks.unknownMark;
  return adapter;
}

/**
 * Identical seed history on every device; subsequent edits use random actors.
 * The server passes its own `dom` to edit notes for AI agents.
 */
export function initialDocument(adapter: SchemaAdapter, html: string, dom: Document = document) {
  const element = dom.createElement("div");
  element.innerHTML = html;
  const pm = DOMParser.fromSchema(adapter.schema).parse(element);
  const doc = A.change(A.init<NoteDocument>({ actor: "00000000000000000000000000000000" }), { time: 0 }, draft => {
    draft.body = "";
    A.updateSpans(draft, ["body"], pmNodeToSpans(adapter, pm));
  });
  return A.save(doc);
}

export function automergeExtension(handle: DocHandle<NoteDocument>) {
  let adapter: SchemaAdapter;
  const source: SyncHandle = {
    doc: () => handle.doc()!,
    change: callback => handle.change(callback),
    onChange(listener) {
      const onChange = ({ doc }: { doc?: A.Doc<NoteDocument> }) => { if (doc) listener(doc); };
      handle.on("change", onChange);
      return () => { handle.off("change", onChange); };
    },
  };
  return Extension.create({
    name: "automerge",
    onBeforeCreate() {
      adapter = editorAdapter(this.editor.schema);
      this.editor.schema = adapter.schema;
      // Extension input rules and node views must use the same node/mark types
      // as the document. ProseMirror compares schema types by identity.
      this.editor.extensionManager.schema = adapter.schema;
      this.editor.options.content = loadNote(adapter, source).toJSON();
    },
    addProseMirrorPlugins() { return [automergeSyncPlugin(adapter, source)]; },
  });
}

export function renderDocument(adapter: SchemaAdapter, doc: A.Doc<NoteDocument>, dom: Document = document) {
  const node = pmDocFromSpans(adapter, A.spans(doc, ["body"]));
  const element = dom.createElement("div");
  element.append(DOMSerializer.fromSchema(adapter.schema).serializeFragment(node.content, { document: dom }));
  return element.innerHTML;
}

/** Upgrade a saved pre-Automerge draft as edits, never as a replacement history. */
export function importDraft(handle: DocHandle<NoteDocument>, adapter: SchemaAdapter, html: string) {
  handle.change(draft => replaceBody(draft, adapter, html));
}

/** Rewrites the body to `html` as edits, so concurrent edits elsewhere merge. */
export function replaceBody(draft: NoteDocument, adapter: SchemaAdapter, html: string, dom: Document = document) {
  const element = dom.createElement("div");
  element.innerHTML = html;
  const node = DOMParser.fromSchema(adapter.schema).parse(element);
  A.updateSpans(draft, ["body"], pmNodeToSpans(adapter, node));
}
