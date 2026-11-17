// @vitest-environment happy-dom
import { expect, test, vi } from "vitest";

const canvas = () => {
  HTMLCanvasElement.prototype.getContext = (() => ({ filter: "", font: "", measureText: (text: string) => ({ width: text.length * 11 }) })) as never;
};
const text = (words: string, versionNonce: number) => ({
  id: "label", type: "text", x: 0, y: 0, width: 50, height: 25, text: words, originalText: words, fontSize: 20, fontFamily: 5,
  version: versionNonce, versionNonce, isDeleted: false, index: "a0",
});

test("text edited on another device replaces the copy this device only loaded, and is not written back over", async () => {
  canvas();
  const { createDiagramSync } = await import("./diagram-sync");
  // Stored without the fields Excalidraw fills in on load, so the loaded element never matches its JSON.
  let values: Record<string, string> = { "el:label": JSON.stringify(text("draft", 1)) };
  const writes: Record<string, string>[] = [];
  const sync = createDiagramSync({ read: () => values, write: (patch) => { writes.push(patch); values = { ...values, ...patch }; }, report: () => {} });
  let scene = [...sync.initialData.elements];
  sync.attach({
    getSceneElementsIncludingDeleted: () => scene, getSceneElements: () => scene, getFiles: () => ({}), addFiles: () => {},
    updateScene: ({ elements }: { elements?: typeof scene }) => { if (elements) scene = elements; },
  } as never);
  sync.open();

  values = { "el:label": JSON.stringify(text("final", 2)) };
  sync.receive(values);
  expect(scene[0]).toMatchObject({ text: "final" });
  sync.save();
  // Only the diagram's search text is refreshed; the element itself is left as the other device wrote it.
  expect(writes.filter((patch) => "el:label" in patch)).toEqual([]);

  // An edit made here is saved, and stands against an older change arriving late.
  scene = [{ ...scene[0], text: "mine", originalText: "mine", version: 3, versionNonce: 3 } as never];
  sync.receive({ "el:label": JSON.stringify(text("late", 4)) });
  expect(scene[0]).toMatchObject({ text: "mine" });
  sync.save();
  expect(JSON.parse(writes.at(-1)!["el:label"])).toMatchObject({ text: "mine" });
}, 30_000);

test("leaving the page saves the drawing, not the scene Excalidraw empties as it unmounts", async () => {
  canvas();
  const { createDiagramSync } = await import("./diagram-sync");
  let values: Record<string, string> = {};
  const sync = createDiagramSync({
    read: () => values,
    write: (patch) => {
      values = Object.fromEntries(Object.entries({ ...values, ...patch }).filter(([, value]) => value));
    },
    report: () => {},
  });
  let scene = [{ id: "box", type: "rectangle", x: 0, y: 0, width: 10, height: 10, version: 1, isDeleted: false }];
  sync.attach({ getSceneElementsIncludingDeleted: () => scene, getSceneElements: () => scene, getFiles: () => ({}) } as never);
  sync.open();
  sync.changed(scene as never);
  sync.close();
  expect(Object.keys(values)).toEqual(["el:box"]);

  // Excalidraw has unmounted; a late change or timer must not erase what was saved.
  scene = [];
  sync.changed(scene as never);
  sync.save();
  expect(Object.keys(values)).toEqual(["el:box"]);
}, 30_000);

const image = (fileId: string) => ({
  id: "picture", type: "image", x: 0, y: 0, width: 10, height: 10, fileId, status: "saved", version: 1, versionNonce: 1, isDeleted: false, index: "a0",
});
const png = { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AAAA", created: 1 };

test("an image is saved inline at once, then swapped for its upload", async () => {
  canvas();
  const { createDiagramSync } = await import("./diagram-sync");
  let values: Record<string, string> = {};
  let finish: (id: string | null) => void = () => {};
  const sync = createDiagramSync({
    read: () => values,
    write: (patch) => { values = { ...values, ...patch }; },
    report: () => {},
    upload: () => new Promise((resolve) => { finish = resolve; }),
  });
  const scene = [image("f1")];
  sync.attach({ getSceneElementsIncludingDeleted: () => scene, getSceneElements: () => scene, getFiles: () => ({ f1: png }), addFiles: () => {} } as never);
  sync.open();
  sync.save();
  // Saved before the upload finishes, so an image added offline is not lost.
  expect(JSON.parse(values["file:f1"])).toMatchObject({ dataURL: png.dataURL });
  finish("attachment-1");
  await vi.waitFor(() => expect(JSON.parse(values["file:f1"])).toEqual({ id: "f1", mimeType: "image/png", created: 1, attachmentId: "attachment-1" }));
  // The uploaded copy is not written back over with the inline one.
  sync.changed([{ ...scene[0], version: 2 }] as never);
  sync.save();
  expect(JSON.parse(values["file:f1"])).not.toHaveProperty("dataURL");
}, 30_000);

test("an image that cannot be uploaded stays inline, and uploaded images are downloaded to draw", async () => {
  canvas();
  const { createDiagramSync } = await import("./diagram-sync");
  let values: Record<string, string> = {
    "el:picture": JSON.stringify(image("f2")),
    "file:f2": JSON.stringify({ id: "f2", mimeType: "image/png", created: 1, attachmentId: "attachment-2" }),
  };
  const added: { id: string; dataURL: string }[] = [];
  const sync = createDiagramSync({
    read: () => values,
    write: (patch) => { values = { ...values, ...patch }; },
    report: () => {},
    upload: async () => null,
    download: async (attachmentId) => `data:image/png;base64,${attachmentId}`,
  });
  let scene = [...sync.initialData.elements];
  sync.attach({
    getSceneElementsIncludingDeleted: () => scene, getSceneElements: () => scene, getFiles: () => ({}),
    addFiles: (files: { id: string; dataURL: string }[]) => added.push(...files),
    updateScene: ({ elements }: { elements?: typeof scene }) => { if (elements) scene = elements; },
  } as never);
  sync.open();
  await vi.waitFor(() => expect(added).toMatchObject([{ id: "f2", dataURL: "data:image/png;base64,attachment-2" }]));

  // Excalidraw does not have f2 in this second scene: still downloading, or it failed. Its upload must not be erased.
  scene = [...scene, { ...image("f1"), id: "offline", index: "a1" } as never];
  sync.attach({
    getSceneElementsIncludingDeleted: () => scene, getSceneElements: () => scene, getFiles: () => ({ f1: png }),
    addFiles: () => {}, updateScene: () => {},
  } as never);
  sync.save();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(JSON.parse(values["file:f1"])).toMatchObject({ dataURL: png.dataURL });
  expect(JSON.parse(values["file:f2"])).toMatchObject({ attachmentId: "attachment-2" });
}, 30_000);
