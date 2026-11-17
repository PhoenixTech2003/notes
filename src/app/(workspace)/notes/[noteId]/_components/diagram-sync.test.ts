// @vitest-environment happy-dom
import { expect, test } from "vitest";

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
