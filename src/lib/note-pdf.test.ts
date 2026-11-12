// @vitest-environment node
import { readFile } from "node:fs/promises";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import type { JSONContent } from "@tiptap/core";
import { afterEach, expect, test, vi } from "vitest";
import { renderNotePdf } from "./note-pdf";

afterEach(() => vi.unstubAllGlobals());

const text = (value: string, marks: JSONContent["marks"] = []): JSONContent => ({ type: "text", text: value, marks });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const cell = (type: string, value: string): JSONContent => ({ type, content: [paragraph(text(value))] });

const everything: JSONContent = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [text("Heading")] },
    paragraph(
      text("Bold ", [{ type: "bold" }]),
      text("italic ", [{ type: "italic" }]),
      text("code ", [{ type: "code" }]),
      text("marked ", [{ type: "highlight" }]),
      text("red ", [{ type: "textStyle", attrs: { color: "var(--text-red)" } }]),
      text("H"), text("2", [{ type: "subscript" }]), text("O → Malaŵi “quoted” "),
      { type: "emoji", attrs: { emoji: "😀", label: "grinning face" } },
      { type: "hardBreak" },
      text("a link", [{ type: "link", attrs: { href: "https://example.com" } }]),
    ),
    { type: "paragraph", attrs: { textAlign: "center" }, content: [text("Centred")] },
    { type: "bulletList", content: [item(paragraph(text("One")), { type: "orderedList", attrs: { start: 3 }, content: [item(paragraph(text("Nested")))] })] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [paragraph(text("Done"))] }] },
    { type: "blockquote", content: [paragraph(text("Quoted"))] },
    { type: "codeBlock", attrs: { language: "typescript" }, content: [text("if (ok) {\n\treturn   1;\n}")] },
    { type: "horizontalRule" },
    { type: "image", attrs: { src: "/api/images/one", width: 200 } },
    { type: "image", attrs: { src: "/api/images/missing", alt: "Missing picture" } },
    { type: "youtube", attrs: { src: "https://www.youtube.com/watch?v=1" } },
    { type: "table", content: [
      { type: "tableRow", content: [cell("tableHeader", "Name"), cell("tableHeader", "Value")] },
      { type: "tableRow", content: [cell("tableCell", "A long cell that wraps onto more than one line in its column"), { type: "tableCell", attrs: { colspan: 1 }, content: [] }] },
    ] },
    paragraph(text("x".repeat(400))),
  ],
};

async function stubFetch({ fonts = true } = {}) {
  const png = await readFile(new URL("../app/apple-icon.png", import.meta.url));
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.startsWith("/fonts/")) return fonts ? new Response(await readFile(new URL(`../../public${url}`, import.meta.url))) : new Response(null, { status: 503 });
    return url.includes("missing") ? new Response(null, { status: 404 }) : new Response(png);
  });
}

/** The names of the fonts a PDF uses. */
function fontNames(pdf: PDFDocument) {
  return pdf.context.enumerateIndirectObjects().flatMap(([, object]) => {
    if (!(object instanceof PDFDict) || object.get(PDFName.of("Type")) !== PDFName.of("Font")) return [];
    return [String(object.get(PDFName.of("BaseFont"))).replace(/^\/([A-Z]{6}\+)?|-\d+$/g, "")];
  });
}

test("renders every kind of note content", async () => {
  await stubFetch();
  const bytes = await renderNotePdf("Everything", everything);
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getTitle()).toBe("Everything");
  const links = pdf.getPages().flatMap((page) => page.node.Annots()?.asArray() ?? []);
  expect(links).toHaveLength(2);
  expect(fontNames(pdf)).toEqual(expect.arrayContaining(["NotoSerif-Regular", "NotoSerif-Bold", "NotoSans-Bold", "NotoSansMono-Regular"]));
});

test("long notes continue onto new pages", async () => {
  await stubFetch();
  const content = Array.from({ length: 200 }, (_, index) => paragraph(text(`Paragraph ${index} `.repeat(8))));
  const pdf = await PDFDocument.load(await renderNotePdf("", { type: "doc", content }));
  expect(pdf.getPageCount()).toBeGreaterThan(5);
});

test("falls back to the built-in fonts when Noto cannot be fetched", async () => {
  await stubFetch({ fonts: false });
  const pdf = await PDFDocument.load(await renderNotePdf("Offline Malaŵi", everything));
  expect(fontNames(pdf)).toContain("Times-Bold");
  expect(fontNames(pdf).some((name) => name.startsWith("Noto"))).toBe(false);
});

/** Each page's text, in order. */
async function pageTexts(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: bytes.slice() }).promise;
  return Promise.all(Array.from({ length: doc.numPages }, async (_, index) => {
    const content = await (await doc.getPage(index + 1)).getTextContent();
    return content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
  }));
}

test("page breaks start a new page, but never a blank one", async () => {
  await stubFetch();
  const pageBreak = { type: "pageBreak" };
  const content = [pageBreak, paragraph(text("Letter")), pageBreak, pageBreak, paragraph(text("Receipts")), pageBreak, paragraph()];
  const pages = await pageTexts(await renderNotePdf("", { type: "doc", content }));
  expect(pages).toEqual(["Letter", "Receipts"]);
});

test("a heading moves to the next page rather than end one", async () => {
  await stubFetch();
  // Fill the page until a heading would only just fit at the bottom.
  for (let count = 30; count < 60; count++) {
    const filler = Array.from({ length: count }, () => paragraph(text("Line")));
    const content = [...filler, { type: "heading", attrs: { level: 2 }, content: [text("Heading")] }, paragraph(text("Body"))];
    const pages = await pageTexts(await renderNotePdf("", { type: "doc", content }));
    expect(pages.findIndex((page) => page.includes("Heading"))).toBe(pages.findIndex((page) => page.includes("Body")));
  }
});
