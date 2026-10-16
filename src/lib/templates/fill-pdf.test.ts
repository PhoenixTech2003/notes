// @vitest-environment node
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { afterEach, expect, test, vi } from "vitest";
import { fillTemplatePdf } from "./fill-pdf";
import { cellsKey, pdfTemplates as templates } from ".";

afterEach(() => vi.unstubAllGlobals());

test.each(templates)("$name fields are unique and sit on their pages", template => {
  const ids = template.fields.map(field => field.id);
  expect(new Set(ids).size).toBe(ids.length);
  const rects = template.fields.flatMap(field => field.kind === "choice" ? field.options.map(option => option.rect) : [field.rect]);
  for (const rect of rects) {
    expect(rect.page).toBeGreaterThanOrEqual(1);
    expect(rect.page).toBeLessThanOrEqual(template.pages.length);
    expect(rect.x + rect.width).toBeLessThanOrEqual(template.pageSize.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(template.pageSize.height);
  }
});

test.each(templates)("$name fills every field into the original PDF", async template => {
  const original = await readFile(new URL(`../../../public${template.pdf}`, import.meta.url));
  vi.stubGlobal("fetch", async () => new Response(original));
  const values = Object.fromEntries(template.fields.map(field => [
    field.id,
    field.kind === "choice" ? field.options[0].value : field.kind === "check" ? "Yes" : "Chiyembekezo Malaŵi",
  ]));
  const filled = await PDFDocument.load(await fillTemplatePdf(template, values));
  expect(filled.getPageCount()).toBe(template.pages.length);
});

test("the selling form is titled with its creation date", () => {
  expect(templates[0].title(new Date(2026, 4, 21))).toBe("21-may-2026 -OMUT-Selling-Form");
});

test("draws widened box rows and image signatures", async () => {
  const [template] = templates;
  const original = await readFile(new URL(`../../../public${template.pdf}`, import.meta.url));
  vi.stubGlobal("fetch", async () => new Response(original));
  const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const bytes = await fillTemplatePdf(template, {
    email: "a.very.long.address@example.com",
    [cellsKey("email")]: "34",
    signature1: pixel,
  });
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(template.pages.length);
});

test("the employment contract is titled with its creation date", () => {
  expect(templates[1].title(new Date(2026, 9, 5))).toBe("5-oct-2026 -Ripple-Africa-Contract");
});
