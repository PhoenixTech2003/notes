import * as A from "@automerge/automerge";
import { pmNodeToSpans, type SchemaAdapter } from "@automerge/prosemirror";
import { pmMarksFromAmMarks } from "@automerge/prosemirror/dist/schema.js";
import { traverseSpans } from "@automerge/prosemirror/dist/traversal.js";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { NoteDocument } from "./automerge-editor";

/**
 * Keeps a ProseMirror editor and a note's Automerge text in step.
 *
 * Local edits never read the whole note back from Automerge. Unchanged
 * top-level blocks are the same node objects before and after a transaction,
 * so only the blocks in between are encoded (each encoding is cached per node)
 * and the minimal difference is written at an offset summed from cached block
 * lengths. Remote changes re-render the note and replace only the range that
 * differs, which costs one walk of the note per incoming merge.
 */

const PATH = ["body"];

type TextPiece = { type: "text"; value: string; marks: A.MarkSet };
type BlockPiece = { type: "block"; value: { [key: string]: A.MaterializeValue } };
type Piece = TextPiece | BlockPiece;
/** `surrogates` counts UTF-16 low surrogates, to convert positions for A.marksAt. */
type Encoded = { pieces: Piece[]; length: number; surrogates: number };

/** The parts of an automerge-repo DocHandle the binding uses. */
export type SyncHandle = {
  doc(): A.Doc<NoteDocument>;
  change(callback: (doc: NoteDocument) => void): void;
  /** Calls back after every change; returns an unsubscribe function. */
  onChange(listener: (doc: A.Doc<NoteDocument>) => void): () => void;
};

export const automergeSyncKey = new PluginKey("automergeSync");

/**
 * The editor document for a note, as pmDocFromSpans builds it, except that
 * structure the schema fills in without a block marker is flagged
 * `isAmgBlock: false` instead of taking the adapter's default of true.
 */
function render(adapter: SchemaAdapter, spans: A.Span[]) {
  type Frame = { tag: string; attrs: Record<string, unknown>; children: PmNode[] };
  const stack: Frame[] = [{ tag: "doc", attrs: {}, children: [] }];
  let blockAttrs: Record<string, unknown> | null = null;
  const attrsFor = (role: string) =>
    role === "render-only" ? { isAmgBlock: false } : (blockAttrs ?? {});
  for (const event of traverseSpans(adapter, spans)) {
    if (event.type === "openTag") {
      stack.push({ tag: event.tag, attrs: { ...attrsFor(event.role), ...event.attrs }, children: [] });
    } else if (event.type === "closeTag") {
      const { tag, attrs, children } = stack.pop()!;
      stack[stack.length - 1].children.push(constructNode(adapter, tag, attrs, children));
    } else if (event.type === "leafNode") {
      stack[stack.length - 1].children.push(constructNode(adapter, event.tag, attrsFor(event.role), []));
    } else if (event.type === "text") {
      stack[stack.length - 1].children.push(
        adapter.schema.text(event.text, pmMarksFromAmMarks(adapter, event.marks)),
      );
    }
    if (event.type === "block") {
      blockAttrs = { isAmgBlock: true, ...event.block.attrs };
      if (event.isUnknown) blockAttrs.unknownBlock = event.block;
    } else {
      blockAttrs = null;
    }
  }
  return constructNode(adapter, "doc", {}, stack[0].children);
}

export const renderNote = (adapter: SchemaAdapter, doc: A.Doc<NoteDocument>) =>
  render(adapter, A.spans(doc, PATH));

/** Splits attributes the schema doesn't know into `unknownAttrs`, as the library does. */
function constructNode(
  adapter: SchemaAdapter,
  name: string,
  attrs: Record<string, unknown>,
  children: PmNode[],
) {
  const known: Record<string, unknown> = {};
  const unknown: Record<string, unknown> = {};
  const spec = adapter.schema.nodes[name]?.spec.attrs ?? {};
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "isAmgBlock" || key === "unknownBlock" || key === "unknownAttrs" || key in spec) {
      known[key] = value;
    } else {
      unknown[key] = value;
    }
  }
  if (Object.keys(unknown).length) known.unknownAttrs = unknown;
  return adapter.schema.node(name, known, children);
}

/**
 * Renders the note for the editor, repairing Automerge first where needed so
 * every editor node has its own block marker:
 *
 * - Concurrent structural edits (and older notes) can leave structure the
 *   schema has to fill in, such as a list item whose marker was deleted while
 *   another device typed in it. Encoding can't reproduce marker-less structure
 *   exactly, so it gets explicit markers.
 * - A merge can also leave a block the schema can't place at all; it becomes
 *   a plain paragraph.
 *
 * Both repairs are small writes that every device makes the same way.
 */
export function loadNote(adapter: SchemaAdapter, handle: SyncHandle) {
  const spans = A.spans(handle.doc(), PATH);
  let usable = spans;
  let rendered: PmNode;
  for (;;) {
    try {
      rendered = render(adapter, usable);
      break;
    } catch (error) {
      const at = firstUnplaceable(adapter, usable);
      if (at === -1) throw error;
      usable = usable.with(at, {
        type: "block",
        value: { type: new A.ImmutableString("paragraph"), parents: [], attrs: {}, isEmbed: false },
      });
    }
  }
  if (usable === spans && !hasImplicitNodes(rendered)) return rendered;
  const explicit = markExplicit(rendered);
  handle.change((doc) =>
    writeDifference(
      adapter,
      doc,
      { index: 0, surrogates: 0 },
      normalise(spans),
      normalise(pmNodeToSpans(adapter, explicit)),
    ),
  );
  return explicit;
}

/** Index of the first span whose block the schema can't place after those before it. */
function firstUnplaceable(adapter: SchemaAdapter, spans: A.Span[]) {
  const renders = (count: number) => {
    try {
      render(adapter, spans.slice(0, count));
      return true;
    } catch {
      return false;
    }
  };
  if (renders(spans.length)) return -1;
  let low = 0;
  let high = spans.length;
  // Smallest prefix length that fails to render; its last span is the culprit.
  while (low < high) {
    const middle = (low + high) >> 1;
    if (renders(middle)) low = middle + 1;
    else high = middle;
  }
  const at = low - 1;
  return spans[at]?.type === "block" ? at : -1;
}

/** Positions of marker-less nodes in the top-level blocks that differ. */
function implicitNodes(before: PmNode, after: PmNode) {
  const { start, endAfter } = changedChildren(before, after);
  const found: number[] = [];
  let pos = 0;
  for (let i = 0; i < endAfter; i++) {
    const child = after.child(i);
    if (i >= start) {
      if (child.attrs.isAmgBlock === false) found.push(pos);
      child.descendants((node, at) => {
        if (!node.isText && node.attrs.isAmgBlock === false) found.push(pos + 1 + at);
      });
    }
    pos += child.nodeSize;
  }
  return found;
}

function hasImplicitNodes(doc: PmNode) {
  let implicit = false;
  doc.descendants((node) => {
    if (!node.isText && node.attrs.isAmgBlock === false) implicit = true;
    return !implicit;
  });
  return implicit;
}

function markExplicit(node: PmNode): PmNode {
  if (node.isText) return node;
  const children: PmNode[] = [];
  node.forEach((child) => children.push(markExplicit(child)));
  const attrs = node.type.name === "doc" ? node.attrs : { ...node.attrs, isAmgBlock: true };
  return node.type.create(attrs, children, node.marks);
}

export function automergeSyncPlugin(adapter: SchemaAdapter, handle: SyncHandle) {
  const encoded = new WeakMap<PmNode, Encoded>();
  // The editor document Automerge currently holds.
  let synced: PmNode;
  let writing = false;

  const encode = (node: PmNode) => {
    let result = encoded.get(node);
    if (!result) {
      const pieces = normalise(pmNodeToSpans(adapter, node));
      result = { pieces, length: piecesLength(pieces), surrogates: surrogatesIn(pieces) };
      encoded.set(node, result);
    }
    return result;
  };

  /** Pieces for children [from, to); a lone top-level block is encoded with its doc. */
  const encodeChildren = (doc: PmNode, from: number, to: number) => {
    if (doc.childCount <= 1) return encode(doc).pieces;
    const pieces: Piece[] = [];
    for (let i = from; i < to; i++) pieces.push(...encode(doc.child(i)).pieces);
    return normalise(pieces);
  };

  const noteLength = (doc: PmNode) => {
    if (doc.childCount <= 1) return encode(doc).length;
    let length = 0;
    for (let i = 0; i < doc.childCount; i++) length += encode(doc.child(i)).length;
    return length;
  };

  const write = (before: PmNode, after: PmNode) => {
    const { start, endBefore, endAfter } = changedChildren(before, after);
    let offset = 0;
    let surrogates = 0;
    for (let i = 0; i < start; i++) {
      offset += encode(before.child(i)).length;
      surrogates += encode(before.child(i)).surrogates;
    }
    const from = encodeChildren(before, start, endBefore);
    const to = encodeChildren(after, start, endAfter);
    writing = true;
    try {
      handle.change((doc) => {
        try {
          writeDifference(adapter, doc, { index: offset, surrogates }, from, to);
        } catch (error) {
          console.error("Rewriting the note after a failed edit", error);
          rewrite(adapter, doc, after);
        }
      });
      // A cheap check that both sides still line up; rewriting is slow but exact.
      if (handle.doc().body.length !== noteLength(after)) {
        console.error("Rewriting the note after it drifted from the editor");
        handle.change((doc) => rewrite(adapter, doc, after));
      }
    } finally {
      writing = false;
    }
  };

  return new Plugin({
    key: automergeSyncKey,
    state: {
      init: (_config, state) => {
        synced = state.doc;
        return null;
      },
      apply: () => null,
    },
    appendTransaction(transactions, _oldState, state) {
      for (const tr of transactions) {
        if (!tr.docChanged) continue;
        if (tr.getMeta(automergeSyncKey) === "remote") {
          synced = tr.doc;
          continue;
        }
        // Commands that copy attributes (setNode from a node selection copies
        // the doc's) can create nodes without markers. Mark them explicit and
        // write everything up to the fix; ProseMirror never shows a plugin the
        // transaction it appended itself.
        const implicit = implicitNodes(synced, state.doc);
        if (implicit.length) {
          const fix = state.tr;
          for (const pos of implicit) fix.setNodeAttribute(pos, "isAmgBlock", true);
          write(synced, fix.doc);
          synced = fix.doc;
          return fix;
        }
        write(synced, tr.doc);
        synced = tr.doc;
      }
      return null;
    },
    view(view) {
      const stop = handle.onChange(() => {
        if (writing) return;
        let rendered: PmNode;
        writing = true;
        try {
          rendered = loadNote(adapter, handle);
        } finally {
          writing = false;
        }
        const { state } = view;
        const start = state.doc.content.findDiffStart(rendered.content);
        if (start == null) return;
        let { a: endA, b: endB } = state.doc.content.findDiffEnd(rendered.content)!;
        const overlap = start - Math.min(endA, endB);
        if (overlap > 0) {
          endA += overlap;
          endB += overlap;
        }
        let tr = state.tr.replace(start, endA, rendered.slice(start, endB));
        if (!tr.doc.eq(rendered)) {
          tr = state.tr.replaceWith(0, state.doc.content.size, rendered.content);
        }
        view.dispatch(
          tr
            .setMeta(automergeSyncKey, "remote")
            .setMeta("addToHistory", false)
            // Another device's text was already autolinked (or not) there.
            .setMeta("preventAutolink", true)
            .setStoredMarks(state.storedMarks),
        );
      });
      return { destroy: stop };
    },
  });
}

/** Whether Automerge holds exactly what the editor document encodes to. */
export function noteMatches(adapter: SchemaAdapter, doc: A.Doc<NoteDocument>, editorDoc: PmNode) {
  const actual = normalise(A.spans(doc, PATH));
  const expected = normalise(pmNodeToSpans(adapter, editorDoc));
  return actual.length === expected.length && actual.every((piece, i) => sameValue(piece, expected[i]));
}

/** Top-level children [start, end) that differ; the rest are the same node objects. */
function changedChildren(before: PmNode, after: PmNode) {
  if (before.childCount <= 1 || after.childCount <= 1) {
    return { start: 0, endBefore: before.childCount, endAfter: after.childCount };
  }
  const shortest = Math.min(before.childCount, after.childCount);
  let start = 0;
  while (start < shortest && before.child(start) === after.child(start)) start++;
  let endBefore = before.childCount;
  let endAfter = after.childCount;
  while (
    endBefore > start &&
    endAfter > start &&
    before.child(endBefore - 1) === after.child(endAfter - 1)
  ) {
    endBefore--;
    endAfter--;
  }
  return { start, endBefore, endAfter };
}

/** The slow, exact fallback: diff the whole note against the editor. */
function rewrite(adapter: SchemaAdapter, doc: NoteDocument, after: PmNode) {
  A.updateSpans(doc, PATH, pmNodeToSpans(adapter, after), adapter.updateSpansConfig());
}

/** Where a region starts in the note, in UTF-16 units and low surrogates before it. */
type Offset = { index: number; surrogates: number };

/**
 * Writes the change from `before` to `after` (pieces starting at `offset`).
 * Restyles in place when only marks or block attributes changed, so text keeps
 * its identity for concurrent edits; otherwise replaces the differing middle.
 */
export function writeDifference(
  adapter: SchemaAdapter,
  doc: NoteDocument,
  offset: Offset,
  before: Piece[],
  after: Piece[],
) {
  const prefix = commonLength(before, after, false);
  const limit = Math.min(piecesLength(before), piecesLength(after)) - prefix;
  const suffix = Math.min(
    commonLength(before.slice().reverse(), after.slice().reverse(), true),
    limit,
  );
  const removed = slicePieces(before, prefix, piecesLength(before) - suffix);
  const inserted = slicePieces(after, prefix, piecesLength(after) - suffix);
  const start = offset.index + prefix;
  if (shape(removed) === shape(inserted)) {
    restyle(adapter, doc, start, removed, inserted);
  } else {
    // A.marksAt counts code points, unlike every other call here.
    const codePoint = (index: number) =>
      index - offset.surrogates - surrogatesIn(slicePieces(after, 0, index - offset.index));
    replace(adapter, doc, start, piecesLength(removed), inserted, codePoint);
  }
}

function restyle(
  adapter: SchemaAdapter,
  doc: NoteDocument,
  start: number,
  before: Piece[],
  after: Piece[],
) {
  const ranges = new Map<string, { start: number; end: number; value: A.MarkValue | null }[]>();
  const add = (name: string, from: number, to: number, value: A.MarkValue | null) => {
    const list = ranges.get(name) ?? [];
    const last = list[list.length - 1];
    if (last && last.end === from && sameValue(last.value, value)) last.end = to;
    else list.push({ start: from, end: to, value });
    ranges.set(name, list);
  };
  let index = start;
  let a = 0;
  let b = 0;
  let inA = 0;
  let inB = 0;
  while (a < before.length && b < after.length) {
    const x = before[a];
    const y = after[b];
    if (x.type === "block" || y.type === "block") {
      if (!sameValue(x.value, y.value)) A.updateBlock(doc, PATH, index, (y as BlockPiece).value);
      index++;
      a++;
      b++;
      continue;
    }
    const length = Math.min(x.value.length - inA, y.value.length - inB);
    for (const name of new Set([...Object.keys(x.marks), ...Object.keys(y.marks)])) {
      if (!sameValue(x.marks[name], y.marks[name])) {
        add(name, index, index + length, y.marks[name] ?? null);
      }
    }
    index += length;
    inA += length;
    inB += length;
    if (inA === x.value.length) {
      a++;
      inA = 0;
    }
    if (inB === y.value.length) {
      b++;
      inB = 0;
    }
  }
  for (const [name, list] of ranges) {
    const expand = expandFor(adapter, name);
    for (const range of list) {
      if (range.value == null) A.unmark(doc, PATH, { ...range, expand }, name);
      else A.mark(doc, PATH, { ...range, expand }, name, range.value);
    }
  }
}

function replace(
  adapter: SchemaAdapter,
  doc: NoteDocument,
  start: number,
  removed: number,
  inserted: Piece[],
  codePoint: (index: number) => number,
) {
  if (removed > 0) A.splice(doc, PATH, start, removed, "");
  let index = start;
  const runs: { start: number; end: number; marks: A.MarkSet }[] = [];
  for (const piece of inserted) {
    if (piece.type === "block") {
      A.splitBlock(doc, PATH, index, piece.value);
      index += 1;
    } else {
      A.splice(doc, PATH, index, 0, piece.value);
      runs.push({ start: index, end: index + piece.value.length, marks: piece.marks });
      index += piece.value.length;
    }
  }
  if (!runs.length) return;
  // Text inserted at one point lands inside the same mark ranges throughout:
  // ones it expanded from, or stale ones anchored to deleted text. Keep a mark
  // every run wants with the value it already has; clear the rest.
  const first = definedMarks(A.marksAt(doc, PATH, codePoint(runs[0].start)));
  const last = definedMarks(A.marksAt(doc, PATH, codePoint(runs[runs.length - 1].end - 1)));
  const kept = new Set<string>();
  for (const name of new Set([...Object.keys(first), ...Object.keys(last)])) {
    if (
      sameValue(first[name], last[name]) &&
      runs.every((run) => sameValue(run.marks[name], first[name]))
    ) {
      kept.add(name);
    } else {
      A.unmark(doc, PATH, { start, end: index, expand: "none" }, name);
    }
  }
  // Apply each run's marks, merging runs that continue the same mark.
  const open = new Map<string, { start: number; end: number; value: A.MarkValue }>();
  const flush = (name: string) => {
    const mark = open.get(name)!;
    A.mark(doc, PATH, { start: mark.start, end: mark.end, expand: expandFor(adapter, name) }, name, mark.value);
    open.delete(name);
  };
  for (const run of runs) {
    for (const [name, mark] of open) {
      if (mark.end !== run.start || !sameValue(run.marks[name], mark.value)) flush(name);
    }
    for (const [name, value] of Object.entries(run.marks)) {
      if (kept.has(name)) continue;
      const mark = open.get(name);
      if (mark) mark.end = run.end;
      else open.set(name, { start: run.start, end: run.end, value });
    }
  }
  for (const name of [...open.keys()]) flush(name);
}

const expandFor = (adapter: SchemaAdapter, name: string) =>
  (adapter.markMappings.find((m) => m.automergeMarkName === name)?.prosemirrorMark.spec
    .inclusive ?? true)
    ? "both"
    : "none";

const definedMarks = (marks: A.MarkSet | undefined): A.MarkSet =>
  Object.fromEntries(Object.entries(marks ?? {}).filter(([, value]) => value != null));

/** Merges neighbouring text with equal marks and drops empty text. */
function normalise(spans: A.Span[] | Piece[]): Piece[] {
  const result: Piece[] = [];
  for (const span of spans) {
    if (span.type === "block") {
      result.push(span);
      continue;
    }
    if (!span.value) continue;
    const marks = definedMarks(span.marks);
    const last = result[result.length - 1];
    if (last?.type === "text" && sameValue(last.marks, marks)) {
      result[result.length - 1] = { ...last, value: last.value + span.value };
    } else {
      result.push({ type: "text", value: span.value, marks });
    }
  }
  return result;
}

function surrogatesIn(pieces: Piece[]) {
  let count = 0;
  for (const piece of pieces) {
    if (piece.type !== "text") continue;
    for (let i = 0; i < piece.value.length; i++) {
      const code = piece.value.charCodeAt(i);
      if (code >= 0xdc00 && code <= 0xdfff) count++;
    }
  }
  return count;
}

const pieceLength = (piece: Piece) => (piece.type === "text" ? piece.value.length : 1);

const piecesLength = (pieces: Piece[]) =>
  pieces.reduce((total, piece) => total + pieceLength(piece), 0);

/** The text with each block as one placeholder: equal shapes differ only in style. */
const shape = (pieces: Piece[]) =>
  pieces.map((piece) => (piece.type === "text" ? piece.value : "\u0000")).join("");

/** Length of the shared leading run, or trailing run when the lists are reversed. */
function commonLength(a: Piece[], b: Piece[], reversed: boolean) {
  let length = 0;
  for (let i = 0; i < a.length && i < b.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.type === "block" || y.type === "block") {
      if (x.type !== y.type || !sameValue(x.value, y.value)) return length;
      length += 1;
      continue;
    }
    if (!sameValue(x.marks, y.marks)) return length;
    const max = Math.min(x.value.length, y.value.length);
    let same = 0;
    while (
      same < max &&
      (reversed
        ? x.value[x.value.length - 1 - same] === y.value[y.value.length - 1 - same]
        : x.value[same] === y.value[same])
    ) {
      same++;
    }
    length += same;
    if (same < x.value.length || same < y.value.length) return length;
  }
  return length;
}

function slicePieces(pieces: Piece[], start: number, end: number) {
  const result: Piece[] = [];
  let index = 0;
  for (const piece of pieces) {
    const length = pieceLength(piece);
    const from = Math.max(start, index);
    const to = Math.min(end, index + length);
    if (from < to) {
      result.push(
        piece.type === "text"
          ? { ...piece, value: piece.value.slice(from - index, to - index) }
          : piece,
      );
    }
    index += length;
  }
  return result;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (A.isImmutableString(a) || A.isImmutableString(b)) {
    return a != null && b != null && String(a) === String(b);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, i) => sameValue(value, b[i]))
    );
  }
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) =>
    sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}
