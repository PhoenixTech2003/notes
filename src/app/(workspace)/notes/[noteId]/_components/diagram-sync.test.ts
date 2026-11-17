// @vitest-environment happy-dom
import { expect, test } from "vitest";

test("leaving the page saves the drawing, not the scene Excalidraw empties as it unmounts", async () => {
  HTMLCanvasElement.prototype.getContext = (() => ({ filter: "", font: "", measureText: (text: string) => ({ width: text.length * 11 }) })) as never;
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
