import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { cellCount, isImageValue } from ".";
import type { FieldRect, PdfTemplate } from "./types";

const INK = rgb(0.08, 0.16, 0.45);
// The printed boxes' stroke, so redrawn boxes match the form.
const BOX = rgb(0.58, 0.59, 0.6);
// The standard PDF fonts only encode Latin-1.
const printable = (text: string) => text.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

/** The template's original PDF with the note's answers written onto it. */
export async function fillTemplatePdf(template: PdfTemplate, values: Record<string, string>) {
  const pdf = await PDFDocument.load(await (await fetch(template.pdf)).arrayBuffer());
  const [mono, sans, script] = await Promise.all([
    pdf.embedFont(StandardFonts.Courier),
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaOblique),
  ]);
  const pages = pdf.getPages();
  // Field rects are measured from the top; PDF drawing starts at the bottom.
  const place = (rect: FieldRect) => {
    const page = pages[rect.page - 1];
    return { page, bottom: page.getHeight() - rect.y - rect.height };
  };
  const write = (page: PDFPage, text: string, x: number, y: number, font: PDFFont, size: number) =>
    page.drawText(printable(text), { x, y, font, size, color: INK });

  const tick = (rect: FieldRect) => {
    const { page, bottom } = place(rect);
    const size = Math.min(rect.width, rect.height);
    const x = rect.x + (rect.width - size) / 2;
    const point = (dx: number, dy: number) => ({ x: x + size * dx, y: bottom + size * dy });
    const stroke = { thickness: 1.4, color: INK };
    page.drawLine({ start: point(0.22, 0.5), end: point(0.42, 0.28), ...stroke });
    page.drawLine({ start: point(0.42, 0.28), end: point(0.8, 0.76), ...stroke });
  };

  for (const field of template.fields) {
    const value = values[field.id] ?? "";
    if (field.kind === "text" && field.cells) {
      const { page, bottom } = place(field.rect);
      const cells = cellCount(field.cells, values, field.id);
      const cell = field.rect.width / cells;
      if (cells !== field.cells) {
        // Paint over the printed boxes and draw the note's narrower ones.
        const { x, width, height } = field.rect;
        page.drawRectangle({ x: x - 0.5, y: bottom - 0.5, width: width + 1, height: height + 1, color: rgb(1, 1, 1) });
        for (let index = 0; index < cells; index++)
          page.drawRectangle({ x: x + index * cell, y: bottom, width: cell, height, borderColor: BOX, borderWidth: 0.5 });
      }
      const size = Math.min(10, cell * 0.75);
      [...value.slice(0, cells)].forEach((char, index) => {
        const width = mono.widthOfTextAtSize(printable(char), size);
        write(page, char, field.rect.x + index * cell + (cell - width) / 2, bottom + (field.rect.height - size * 0.6) / 2, mono, size);
      });
      continue;
    }
    if (!value) continue;
    if (field.kind === "choice") {
      const option = field.options.find((candidate) => candidate.value === value);
      if (option) tick(option.rect);
      continue;
    }
    const { rect } = field;
    const { page, bottom } = place(rect);
    if (field.kind === "check") tick(rect);
    else if (field.kind === "signature" && isImageValue(value)) {
      // pdf-lib reads data URLs directly.
      const image = value.startsWith("data:image/png") ? await pdf.embedPng(value) : await pdf.embedJpg(value);
      const scale = Math.min((rect.width - 6) / image.width, (rect.height - 6) / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      page.drawImage(image, { x: rect.x + (rect.width - width) / 2, y: bottom + (rect.height - height) / 2, width, height });
    } else if (field.kind === "signature") {
      const size = 16;
      const width = script.widthOfTextAtSize(printable(value), size);
      write(page, value, rect.x + Math.max(4, (rect.width - width) / 2), bottom + 10, script, size);
    } else write(page, value, rect.x + 2, bottom + 2, sans, 9);
  }
  return pdf.save();
}

