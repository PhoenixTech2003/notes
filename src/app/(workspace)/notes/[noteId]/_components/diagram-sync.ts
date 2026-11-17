import {
  CaptureUpdateAction, convertToExcalidrawElements, getCommonBounds, getSceneVersion, newElementWith, restoreElements,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  ELEMENT, FILE, MAX_VALUE_CHARS, MERMAID, MERMAID_ERROR, TEXT, readElements, readMermaid, sceneText, storedFiles, type SceneElement, type StoredFile,
} from "@/lib/templates/diagram";

type Values = Record<string, string>;
const SAVE_DELAY_MS = 500;
const NEVER = { captureUpdate: CaptureUpdateAction.NEVER } as const;

/** The images stored inline, as Excalidraw loads them; uploaded ones are downloaded. */
export function readFiles(values: Values): BinaryFiles {
  const files: BinaryFiles = {};
  for (const file of storedFiles(values)) if (file.dataURL) files[file.id] = file as BinaryFileData;
  return files;
}
/** Elements bottom to top by their fractional index; ones without a place yet stay on top, in the order given. */
const inOrder = <T extends { index?: string | null }>(elements: readonly T[]) =>
  [...elements].sort((a, b) => ((a.index ?? "￿") < (b.index ?? "￿") ? -1 : (a.index ?? "￿") > (b.index ?? "￿") ? 1 : 0));
const centre = (element: ExcalidrawElement) => {
  const end = "points" in element ? element.points.at(-1) : undefined;
  return end ? [element.x + end[0] / 2, element.y + end[1] / 2] : [element.x + element.width / 2, element.y + element.height / 2];
};

/**
 * Keeps an Excalidraw canvas and a note's template values the same: edits made
 * here are saved one key per changed element, and elements changed elsewhere
 * (another device, or an AI agent) are drawn in. An element edited here since
 * it was last saved keeps this device's version.
 */
export function createDiagramSync({ read, write, report, upload, download }: {
  read: () => Values;
  write: (patch: Values) => void;
  /** Why the diagram cannot be saved, or "" once it can. */
  report: (problem: string) => void;
  /** Uploads an image and returns its attachment id, or null when it has to stay inline for now. */
  upload?: (file: BinaryFileData) => Promise<string | null>;
  /** An uploaded image as a data URL, which is what Excalidraw draws. */
  download?: (attachmentId: string) => Promise<string>;
}) {
  /** Every element and file key as this device last read or wrote it. */
  const known = new Map<string, string>();
  /**
   * Each element's `versionNonce`, which Excalidraw changes with every edit, as
   * of when it was last saved or received. An element is edited here exactly
   * when its nonce has moved on; comparing JSON would not do, because
   * Excalidraw tidies elements as it loads them.
   */
  const synced = new Map<string, number>();
  const drawing = new Set<string>();
  const uploading = new Set<string>();
  const downloaded = new Set<string>();
  let api: ExcalidrawImperativeAPI | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let measuring = false;
  /** Set once the page is left: Excalidraw empties its scene as it unmounts, which must not be saved as an erased diagram. */
  let closed = false;

  const initial = read();
  for (const [key, value] of Object.entries(initial)) if (key.startsWith(ELEMENT) || key.startsWith(FILE)) known.set(key, value);
  const initialElements = restoreElements(readElements(initial) as unknown as ExcalidrawElement[], null, { repairBindings: true });
  /** The scene as last saved or received, so only edits made here are saved. */
  let version = getSceneVersion(initialElements);
  for (const element of initialElements) synced.set(element.id, element.versionNonce);

  function save() {
    clearTimeout(timer);
    timer = undefined;
    if (!api || closed) return;
    const next = new Map(known);
    const patch: Values = {};
    const set = (key: string, value: string) => {
      if ((next.get(key) ?? "") === value) return;
      patch[key] = value;
      if (value) next.set(key, value); else next.delete(key);
    };
    const elements = api.getSceneElementsIncludingDeleted();
    const live = elements.filter((element) => !element.isDeleted);
    const files = api.getFiles();
    const kept = new Set<string>();
    const saved: ExcalidrawElement[] = [];
    for (const element of live) {
      const key = `${ELEMENT}${element.id}`;
      kept.add(key);
      // Only what was edited here is written, so a stale copy never replaces another device's edit.
      if (!known.has(key) || synced.get(element.id) !== element.versionNonce) {
        set(key, JSON.stringify(element));
        saved.push(element);
      }
      if (element.type !== "image" || !element.fileId) continue;
      // Kept while still downloading, or when it could not be, as long as an element shows it.
      const fileKey = `${FILE}${element.fileId}`;
      kept.add(fileKey);
      const file = files[element.fileId];
      if (!file) continue;
      const stored = known.get(fileKey);
      // Kept inline until it is uploaded, so an image added offline is saved too.
      if (!stored) {
        const { id, mimeType, dataURL, created } = file;
        const inline = JSON.stringify({ id, mimeType, dataURL, created });
        if (inline.length <= MAX_VALUE_CHARS) set(fileKey, inline);
      }
      if (!stored || (JSON.parse(stored) as StoredFile).dataURL) void uploadFile(file);
    }
    // Deleted here, or dropped when a file was opened over the canvas.
    for (const key of known.keys()) if (!kept.has(key)) set(key, "");
    const text = sceneText(live as unknown as SceneElement[]);
    if ((read()[TEXT] ?? "") !== text) patch[TEXT] = text;
    if (!Object.keys(patch).length) return;
    if (Object.values(patch).some((value) => value.length > MAX_VALUE_CHARS))
      return report("A drawing in this diagram is too large to save. Split it into smaller pieces.");
    report("");
    known.clear();
    for (const [key, value] of next) known.set(key, value);
    for (const element of saved) synced.set(element.id, element.versionNonce);
    for (const id of [...synced.keys()]) if (!known.has(`${ELEMENT}${id}`)) synced.delete(id);
    write(patch);
  }
  /** Swaps an inline image for an uploaded one, which keeps the diagram's rows small. */
  async function uploadFile(file: BinaryFileData) {
    if (!upload || uploading.has(file.id)) return;
    uploading.add(file.id);
    const key = `${FILE}${file.id}`;
    try {
      const attachmentId = await upload(file);
      if (!attachmentId) {
        if (!known.has(key)) report("Large images are saved once you're online.");
        return;
      }
      // Removed while it uploaded.
      if (!known.has(key) && !api?.getSceneElements().some((element) => element.type === "image" && element.fileId === file.id)) return;
      const value = JSON.stringify({ id: file.id, mimeType: file.mimeType, created: file.created, attachmentId } satisfies StoredFile);
      known.set(key, value);
      downloaded.add(file.id);
      write({ [key]: value });
      report("");
    } catch {
      // Stays inline; a later save tries again.
    } finally {
      uploading.delete(file.id);
    }
  }
  /** Draws an uploaded image once it has downloaded. */
  function fetchFile(file: StoredFile) {
    if (!file.attachmentId || !download || downloaded.has(file.id)) return;
    downloaded.add(file.id);
    download(file.attachmentId).then(
      (dataURL) => { if (!closed) api?.addFiles([{ id: file.id, mimeType: file.mimeType, created: file.created, dataURL } as BinaryFileData]); },
      () => downloaded.delete(file.id),
    );
  }
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY_MS);
  };

  /** Text an agent wrote arrives with estimated sizes: measure it and centre labels on their shapes. */
  async function measure() {
    if (measuring || !api?.getSceneElements().some((element) => element.customData?.agent)) return;
    measuring = true;
    try {
      await document.fonts.load("20px Excalifont").catch(() => undefined);
      if (closed) return;
      const elements = restoreElements(api.getSceneElementsIncludingDeleted(), null, { refreshDimensions: true, repairBindings: true });
      const byId = new Map(elements.map((element) => [element.id, element]));
      api.updateScene({
        ...NEVER,
        elements: elements.map((element) => {
          if (!element.customData?.agent) return element;
          const container = element.type === "text" && element.containerId ? byId.get(element.containerId) : undefined;
          if (!container) return newElementWith(element, { customData: undefined });
          const [x, y] = centre(container);
          return newElementWith(element, { customData: undefined, x: x - element.width / 2, y: y - element.height / 2 });
        }),
      });
      saveSoon();
    } finally {
      measuring = false;
    }
  }

  /** Draws Mermaid code an agent sent, beside what is already there. Every device gives its elements the same ids. */
  async function drawMermaid(id: string, code: string) {
    try {
      const { parseMermaidToExcalidraw } = await import("@excalidraw/mermaid-to-excalidraw");
      const { elements: skeleton, files } = await parseMermaidToExcalidraw(code);
      if (!api || closed) return;
      const converted = convertToExcalidrawElements(skeleton, { regenerateIds: true });
      const ids = new Map(converted.map((element, at) => [element.id, `${id}-${at}`]));
      const mine = new Set(ids.values());
      let drawn = JSON.parse(JSON.stringify(converted), (_key, value: unknown) =>
        (typeof value === "string" ? ids.get(value) ?? value : value)) as ExcalidrawElement[];
      const existing = api.getSceneElements();
      const [left, top] = getCommonBounds(drawn);
      const [, existingTop, existingRight] = existing.length ? getCommonBounds(existing) : [0, top, left - 80];
      drawn = drawn.map((element) => ({ ...element, x: element.x + existingRight + 80 - left, y: element.y + existingTop - top, index: null }));
      if (files) api.addFiles(Object.values(files));
      api.updateScene({
        elements: restoreElements([...api.getSceneElementsIncludingDeleted().filter((element) => !mine.has(element.id)), ...drawn], null),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      api.scrollToContent(api.getSceneElements().filter((element) => mine.has(element.id)), { fitToViewport: true, viewportZoomFactor: 0.8, animate: true });
      save();
      write({ [`${MERMAID}${id}`]: "" });
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      write({ [`${MERMAID}${id}`]: "", [`${MERMAID_ERROR}${id}`]: error.slice(0, 500) });
    }
  }
  function drawPending(values: Values) {
    for (const { id, code } of readMermaid(values)) {
      if (drawing.has(id)) continue;
      drawing.add(id);
      void drawMermaid(id, code);
    }
  }

  /** Draws in what changed in the note's values since this device last read them. */
  function receive(values: Values) {
    if (!api || closed) return;
    const scene = api.getSceneElementsIncludingDeleted();
    const local = new Map(scene.map((element) => [element.id, element]));
    // Edited here and not saved yet: this device's version stands, and is saved next.
    const unsaved = (key: string) => {
      const mine = local.get(key.slice(ELEMENT.length));
      return !!mine && (mine.isDeleted ? known.has(key) : synced.get(mine.id) !== mine.versionNonce);
    };
    const incoming = new Map<string, ExcalidrawElement>();
    const gone = new Set<string>();
    for (const [key, value] of Object.entries(values)) {
      if (known.get(key) === value) continue;
      if (key.startsWith(FILE)) {
        known.set(key, value);
        api.addFiles(Object.values(readFiles({ [key]: value })));
        for (const file of storedFiles({ [key]: value })) fetchFile(file);
      } else if (key.startsWith(ELEMENT) && !unsaved(key)) {
        try {
          const element = JSON.parse(value) as ExcalidrawElement;
          incoming.set(element.id, element);
          known.set(key, value);
        } catch {}
      }
    }
    for (const key of [...known.keys()]) {
      if (key in values || (key.startsWith(ELEMENT) && unsaved(key))) continue;
      known.delete(key);
      if (!key.startsWith(ELEMENT)) continue;
      gone.add(key.slice(ELEMENT.length));
      synced.delete(key.slice(ELEMENT.length));
    }
    if (incoming.size || gone.size) {
      const merged = [...scene.filter((element) => !gone.has(element.id) && !incoming.has(element.id)), ...incoming.values()];
      api.updateScene({ ...NEVER, elements: restoreElements(inOrder(merged), null, { repairBindings: true }) });
      // Not this device's edit, so there is nothing new to save.
      const drawn = api.getSceneElementsIncludingDeleted();
      version = getSceneVersion(drawn);
      for (const element of drawn) if (incoming.has(element.id)) synced.set(element.id, element.versionNonce);
      void measure();
    }
    drawPending(values);
  }

  return {
    initialData: {
      elements: initialElements,
      files: readFiles(initial),
      scrollToContent: true,
    },
    attach(next: ExcalidrawImperativeAPI) {
      api = next;
      for (const file of storedFiles(initial)) fetchFile(file);
      void measure();
      // Anything that arrived while the canvas was loading, and Mermaid code waiting to be drawn.
      receive(read());
    },
    /** Excalidraw's `onChange`, which also fires for scrolling and selecting. */
    changed(elements: readonly ExcalidrawElement[]) {
      const next = getSceneVersion(elements);
      if (next === version) return;
      version = next;
      saveSoon();
    },
    save,
    receive,
    open() {
      closed = false;
    },
    /** Saves what the delay is still holding, then stops reading the canvas. Call before Excalidraw unmounts. */
    close() {
      save();
      closed = true;
    },
    openMermaid() {
      api?.updateScene({ ...NEVER, appState: { openDialog: { name: "ttd", tab: "mermaid" } } });
    },
  };
}
