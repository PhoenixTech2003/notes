import { describe, expect, test } from "vitest";
import { alignmentLines, pasted, snapPoint, snapRect, withKind, type EditableField } from "./editing";

const page = { width: 600, height: 800 };
const all = { left: true, right: true, top: true, bottom: true };

describe("snapping", () => {
  const lines = alignmentLines([{ page: 1, x: 100, y: 100, width: 50, height: 20 }], page);

  test("a moved box snaps its left edge to a nearby edge and reports the guide", () => {
    const { rect, guides } = snapRect({ page: 1, x: 103, y: 300, width: 80, height: 12 }, lines, 5, all);
    expect(rect.x).toBe(100);
    expect(guides.x).toContain(100);
  });

  test("a moved box snaps its centre to the page centre", () => {
    const { rect, guides } = snapRect({ page: 1, x: 262, y: 500, width: 80, height: 12 }, lines, 5, all);
    expect(rect.x + rect.width / 2).toBe(300);
    expect(guides.x).toContain(300);
  });

  test("resizing snaps only the dragged edge", () => {
    const { rect } = snapRect({ page: 1, x: 40, y: 300, width: 108, height: 12 }, lines, 5, { left: false, right: true, top: false, bottom: true });
    expect(rect.x).toBe(40);
    expect(rect.x + rect.width).toBe(150);
  });

  test("boxes far from any line stay put", () => {
    const start = { page: 1, x: 420, y: 610, width: 30, height: 12 };
    expect(snapRect(start, lines, 5, all).rect).toEqual(start);
    expect(snapPoint({ x: 420, y: 610 }, lines, 5).guides).toEqual({ x: [], y: [] });
  });
});

test("a pasted field gets a new id, moves off the original and stays on the template's pages", () => {
  const field: EditableField = { kind: "text", id: "a", label: "Name", rect: { page: 3, x: 10, y: 10, width: 100, height: 12 }, color: "#b3261e" };
  const copy = pasted(field, 2, page, 10);
  expect(copy.id).not.toBe("a");
  expect(copy).toMatchObject({ label: "Name", color: "#b3261e", rect: { page: 2, x: 20, y: 20 } });
});

test("changing a field's kind keeps its ink and size", () => {
  const field: EditableField = { kind: "text", id: "a", label: "Name", rect: { page: 1, x: 0, y: 0, width: 120, height: 14 }, color: "#1f2124", fontSize: 12 };
  expect(withKind(field, "boxes")).toMatchObject({ cells: 10, color: "#1f2124", fontSize: 12 });
  expect(withKind(field, "check")).toEqual({ kind: "check", id: "a", label: "Name", rect: field.rect, color: "#1f2124" });
});
