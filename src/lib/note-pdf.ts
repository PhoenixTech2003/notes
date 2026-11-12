import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFString, StandardFonts, rgb, type Color, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { JSONContent } from "@tiptap/core";
import { fluentEmojiUrl } from "@/lib/emoji";

// A4 in points, with 20 mm margins.
const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 56;

const INK = rgb(0.1, 0.1, 0.11);
const MUTED = rgb(0.42, 0.42, 0.45);
const LINK = rgb(0.23, 0.36, 0.82);
const RULE = rgb(0.82, 0.82, 0.84);
const SHADE = rgb(0.95, 0.95, 0.96);
const MARK = rgb(1, 0.92, 0.55);
// The light theme's text colours from globals.css.
const COLOURS: Record<string, Color> = {
  "var(--text-blue)": rgb(0.227, 0.357, 0.816),
  "var(--text-red)": rgb(0.784, 0.271, 0.239),
  "var(--text-green)": rgb(0.31, 0.478, 0.29),
  "var(--text-ochre)": rgb(0.659, 0.471, 0.118),
  "var(--text-grey)": rgb(0.408, 0.424, 0.447),
};
// Noto, subset to Latin, Greek, Cyrillic and common symbols (public/fonts), in
// regular, bold, italic and bold italic order. Headings are always bold and code never italic.
const NOTO = {
  serif: ["NotoSerif-Regular", "NotoSerif-Bold", "NotoSerif-Italic", "NotoSerif-BoldItalic"],
  sans: ["NotoSans-Bold", "NotoSans-Bold", "NotoSans-BoldItalic", "NotoSans-BoldItalic"],
  mono: ["NotoSansMono-Regular", "NotoSansMono-Bold", "NotoSansMono-Regular", "NotoSansMono-Bold"],
};
// Built into every PDF reader, for when the Noto files cannot be fetched, such as offline.
const STANDARD: Record<Family, string[]> = {
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  sans: [StandardFonts.HelveticaBold, StandardFonts.HelveticaBold, StandardFonts.HelveticaBoldOblique, StandardFonts.HelveticaBoldOblique],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.Courier, StandardFonts.CourierBold],
};
// Common symbols some fonts lack, spelled with characters they have.
const SUBSTITUTES: Record<string, string> = { "→": "->", "←": "<-", "↔": "<->", "≠": "!=", "≤": "<=", "≥": ">=" };

type Family = keyof typeof NOTO;
type Base = { family: Family; size: number; bold?: boolean; italic?: boolean };
type Style = { font: PDFFont; size: number; color: Color; rise: number; underline: boolean; strike: boolean; shade?: Color; link?: string };
type Piece = { style: Style; width: number; text?: string; image?: PDFImage };
type Token = Piece | "break";
type Line = { pieces: Piece[]; width: number; height: number; size: number };
/** Draws alongside every line in a box, like a quote's bar or a code block's background. */
type Decoration = (page: PDFPage, top: number, bottom: number) => void;
type Box = { x: number; width: number; decorate: Decoration[] };

const BODY: Base = { family: "serif", size: 11 };
const CELL: Base = { family: "serif", size: 10 };
const CODE: Base = { family: "mono", size: 9 };
const HEADINGS: Record<number, Base> = {
  2: { family: "sans", size: 16, bold: true },
  3: { family: "sans", size: 13.5, bold: true },
  4: { family: "sans", size: 11.5, bold: true },
};

/** A note laid out as a PDF, with selectable text and working links. */
export async function renderNotePdf(title: string, content: JSONContent) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const fonts = await embedFonts(pdf);
  const images = await embedImages(pdf, content);

  let page = pdf.addPage([WIDTH, HEIGHT]);
  let y = HEIGHT - MARGIN;
  // A list item's bullet, drawn beside the first line of its content.
  let marker: ((page: PDFPage, baseline: number) => void) | undefined;

  const atTop = () => y === HEIGHT - MARGIN;
  const newPage = () => {
    page = pdf.addPage([WIDTH, HEIGHT]);
    y = HEIGHT - MARGIN;
  };
  // Anything taller than a page starts on a fresh one and overflows.
  const ensure = (height: number) => {
    if (y - height < MARGIN && !atTop()) newPage();
  };
  const gap = (box: Box, height: number) => {
    if (atTop()) return;
    if (y - height < MARGIN) return newPage();
    box.decorate.forEach((draw) => draw(page, y, y - height));
    y -= height;
  };
  const decorate = (box: Box, height: number) => box.decorate.forEach((draw) => draw(page, y, y - height));
  const takeMarker = (baseline: number) => {
    marker?.(page, baseline);
    marker = undefined;
  };

  function styleOf(base: Base, marks: JSONContent["marks"] = []): Style {
    const mark = (type: string) => marks.find((candidate) => candidate.type === type);
    const code = Boolean(mark("code"));
    const font = fonts[code ? "mono" : base.family][(base.bold || mark("bold") ? 1 : 0) + (base.italic || mark("italic") ? 2 : 0)];
    const script = mark("superscript") ? 1 : mark("subscript") ? -1 : 0;
    const href = String(mark("link")?.attrs?.href ?? "");
    const link = /^(https?|mailto):/i.test(href) ? href : undefined;
    const size = (code ? 0.9 : 1) * (script ? 0.7 : 1) * base.size;
    return {
      font,
      size,
      color: link ? LINK : (COLOURS[String(mark("textStyle")?.attrs?.color)] ?? INK),
      rise: script * base.size * (script > 0 ? 0.35 : 0.15),
      underline: Boolean(link || mark("underline")),
      strike: Boolean(mark("strike")),
      shade: code ? SHADE : mark("highlight") ? MARK : undefined,
      link,
    };
  }

  function tokens(nodes: JSONContent[] = [], base: Base): Token[] {
    const out: Token[] = [];
    for (const node of nodes) {
      if (node.type === "hardBreak") out.push("break");
      else if (node.type === "emoji") {
        const style = styleOf(base, node.marks);
        const image = images.get(fluentEmojiUrl(String(node.attrs?.emoji)) ?? "");
        out.push(image ? { style, image, width: style.size * 1.15 } : piece(String(node.attrs?.emoji), style));
      } else if (node.type === "text" && node.text) {
        const style = styleOf(base, node.marks);
        for (const part of node.text.replaceAll("\t", "    ").split(/( +|\n)/)) {
          if (part === "\n") out.push("break");
          else if (part) out.push(piece(part, style));
        }
      }
    }
    return out;
  }

  function flow(lines: Line[], box: Box, align?: string) {
    for (const line of lines) {
      ensure(line.height);
      decorate(box, line.height);
      const baseline = baselineOf(y, line);
      takeMarker(baseline);
      const offset = align === "center" ? (box.width - line.width) / 2 : align === "right" ? box.width - line.width : 0;
      drawLine(page, line, box.x + offset, baseline);
      y -= line.height;
    }
  }

  const paragraph = (nodes: JSONContent[] | undefined, base: Base, box: Box, align?: string) =>
    flow(layout(tokens(nodes, base), box.width, base.size, base.family === "sans" ? 1.3 : 1.5), box, align);

  function blocks(nodes: JSONContent[] = [], box: Box, spacing = 7) {
    nodes.forEach((node, index) => {
      if (index) gap(box, node.type === "heading" ? 14 : spacing);
      block(node, box, index < nodes.length - 1);
    });
  }

  function block(node: JSONContent, box: Box, followed = false) {
    const align = node.attrs?.textAlign as string | undefined;
    switch (node.type) {
      case "paragraph":
        return paragraph(node.content, BODY, box, align);
      case "heading": {
        const base = HEADINGS[Number(node.attrs?.level)] ?? HEADINGS[2];
        const lines = layout(tokens(node.content, base), box.width, base.size, 1.3);
        // Keep a heading on the same page as the first line after it.
        if (followed) ensure(lines.reduce((sum, line) => sum + line.height, 7 + BODY.size * 1.5));
        return flow(lines, box, align);
      }
      case "pageBreak":
        if (followed && !atTop()) newPage();
        return;
      case "blockquote":
        return blocks(node.content, {
          x: box.x + 14,
          width: box.width - 14,
          decorate: [...box.decorate, (page, top, bottom) => page.drawRectangle({ x: box.x, y: bottom, width: 2.5, height: top - bottom, color: RULE })],
        });
      case "codeBlock": {
        const code: Box = {
          x: box.x + 8,
          width: box.width - 16,
          decorate: [...box.decorate, (page, top, bottom) => page.drawRectangle({ x: box.x, y: bottom, width: box.width, height: top - bottom, color: SHADE })],
        };
        gap(code, 6);
        flow(layout(tokens(node.content, CODE), code.width, CODE.size, 1.45), code);
        return gap(code, 6);
      }
      case "bulletList":
      case "orderedList":
      case "taskList":
        return list(node, box);
      case "horizontalRule":
        ensure(12);
        decorate(box, 12);
        page.drawLine({ start: { x: box.x, y: y - 6 }, end: { x: box.x + box.width, y: y - 6 }, thickness: 0.75, color: RULE });
        y -= 12;
        return;
      case "image":
        return image(node, box);
      case "youtube": {
        const src = String(node.attrs?.src ?? "");
        return paragraph([{ type: "text", text: `YouTube video: ${src}`, marks: [{ type: "link", attrs: { href: src } }] }], BODY, box);
      }
      case "table":
        return table(node, box);
      default:
        blocks(node.content, box);
    }
  }

  function list(node: JSONContent, box: Box) {
    const inner: Box = { ...box, x: box.x + 20, width: box.width - 20 };
    let number = Number(node.attrs?.start ?? 1);
    node.content?.forEach((item, index) => {
      if (index) gap(box, 3);
      const label = node.type === "orderedList" ? `${number++}.` : "•";
      const checked = Boolean(item.attrs?.checked);
      marker = (page, baseline) => {
        if (node.type === "taskList") return drawCheckbox(page, inner.x - 15, baseline, checked);
        const font = fonts.serif[0];
        page.drawText(label, { x: inner.x - 6 - font.widthOfTextAtSize(label, BODY.size), y: baseline, font, size: BODY.size, color: INK });
      };
      blocks(item.content, inner, 3);
    });
  }

  function image(node: JSONContent, box: Box) {
    const embedded = images.get(String(node.attrs?.src));
    if (!embedded) return paragraph([{ type: "text", text: String(node.attrs?.alt || "[Image]") }], { ...BODY, italic: true }, box);
    // The editor sizes images in CSS pixels; a point is 4/3 of one.
    let width = Math.min(box.width, (Number(node.attrs?.width) || embedded.width) * 0.75);
    let height = (width * embedded.height) / embedded.width;
    const tallest = HEIGHT - 2 * MARGIN;
    if (height > tallest) [width, height] = [(width * tallest) / height, tallest];
    ensure(height);
    decorate(box, height);
    takeMarker(y - BODY.size);
    page.drawImage(embedded, { x: box.x, y: y - height, width, height });
    y -= height;
  }

  function table(node: JSONContent, box: Box) {
    const rows = node.content ?? [];
    const span = (cell: JSONContent) => Number(cell.attrs?.colspan ?? 1);
    const columns = Math.max(1, ...rows.map((row) => (row.content ?? []).reduce((sum, cell) => sum + span(cell), 0)));
    const pad = 5;
    for (const row of rows) {
      const cells = (row.content ?? []).map((cell) => {
        const width = (box.width / columns) * span(cell);
        const header = cell.type === "tableHeader";
        const base = header ? { ...CELL, bold: true } : CELL;
        const lines = textblocks(cell).flatMap((text) => layout(tokens(text.content, base), width - 2 * pad, base.size, 1.4));
        return { width, header, lines, height: lines.reduce((sum, line) => sum + line.height, 2 * pad) };
      });
      if (!cells.length) continue;
      const height = Math.max(...cells.map((cell) => cell.height));
      ensure(height);
      decorate(box, height);
      takeMarker(y - pad - CELL.size);
      let x = box.x;
      for (const cell of cells) {
        page.drawRectangle({ x, y: y - height, width: cell.width, height, borderColor: RULE, borderWidth: 0.75, color: cell.header ? SHADE : undefined });
        let top = y - pad;
        for (const line of cell.lines) {
          drawLine(page, line, x + pad, baselineOf(top, line));
          top -= line.height;
        }
        x += cell.width;
      }
      y -= height;
    }
  }

  // The title names the file and the PDF; only the note's own headings show on the page.
  const sheet: Box = { x: MARGIN, width: WIDTH - 2 * MARGIN, decorate: [] };
  // The editor keeps an empty line at the end, which must not fill a page of its own after a page break.
  const body = [...(content.content ?? [])];
  while (body.length && body[body.length - 1].type === "paragraph" && !body[body.length - 1].content?.length) body.pop();
  blocks(body, sheet);
  return pdf.save();
}

/** Greedy line breaking; spaces at a wrap are dropped, spaces after a hard break are kept. */
function layout(tokens: Token[], width: number, size: number, leading: number): Line[] {
  const lines: Line[] = [];
  let line: Piece[] = [];
  let lineWidth = 0;
  let word: Piece[] = [];
  const push = () => {
    while (line.length && isSpace(line[line.length - 1])) lineWidth -= line.pop()!.width;
    const lineSize = Math.max(size, ...line.map((piece) => piece.style.size));
    lines.push({ pieces: line, width: lineWidth, size: lineSize, height: lineSize * leading });
    line = [];
    lineWidth = 0;
  };
  const add = (pieces: Piece[]) => {
    const added = pieces.reduce((sum, piece) => sum + piece.width, 0);
    if (line.length && lineWidth + added > width) push();
    line.push(...pieces);
    lineWidth += added;
  };
  const placeWord = () => {
    const wordWidth = word.reduce((sum, piece) => sum + piece.width, 0);
    // A word wider than the line breaks between its characters.
    if (wordWidth > width) word.flatMap(splitCharacters).forEach((piece) => add([piece]));
    else if (word.length) add(word);
    word = [];
  };
  for (const token of tokens) {
    if (token === "break") {
      placeWord();
      push();
    } else if (isSpace(token)) {
      placeWord();
      if (line.length && lineWidth + token.width > width) push();
      else {
        line.push(token);
        lineWidth += token.width;
      }
    } else word.push(token);
  }
  placeWord();
  push();
  return lines;
}

function drawLine(page: PDFPage, line: Line, x: number, baseline: number) {
  let link: { href: string; start: number; end: number } | undefined;
  const addLink = () => {
    if (link) linkArea(page, link.href, [link.start, baseline - line.size * 0.3, link.end, baseline + line.size * 0.9]);
    link = undefined;
  };
  for (const { style, width, text, image } of line.pieces) {
    const y = baseline + style.rise;
    if (style.shade) page.drawRectangle({ x, y: y - style.size * 0.25, width, height: style.size * 1.15, color: style.shade });
    if (image) page.drawImage(image, { x, y: y - style.size * 0.2, width, height: width });
    else if (text) page.drawText(text, { x, y, font: style.font, size: style.size, color: style.color });
    const rule = (at: number) => page.drawLine({ start: { x, y: at }, end: { x: x + width, y: at }, thickness: style.size / 18, color: style.color });
    if (style.underline) rule(y - style.size * 0.12);
    if (style.strike) rule(y + style.size * 0.3);
    if (style.link !== link?.href) {
      addLink();
      if (style.link) link = { href: style.link, start: x, end: x };
    }
    if (link) link.end = x + width;
    x += width;
  }
  addLink();
}

function drawCheckbox(page: PDFPage, x: number, baseline: number, checked: boolean) {
  const size = 8;
  page.drawRectangle({ x, y: baseline - 0.5, width: size, height: size, borderColor: MUTED, borderWidth: 0.75 });
  if (!checked) return;
  const point = (dx: number, dy: number) => ({ x: x + size * dx, y: baseline - 0.5 + size * dy });
  page.drawLine({ start: point(0.2, 0.5), end: point(0.42, 0.25), thickness: 1.2, color: INK });
  page.drawLine({ start: point(0.42, 0.25), end: point(0.82, 0.78), thickness: 1.2, color: INK });
}

function linkArea(page: PDFPage, href: string, rect: number[]) {
  const { context } = page.doc;
  const annotation = context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(href) } });
  page.node.addAnnot(context.register(annotation));
}

const baselineOf = (top: number, line: Line) => top - line.height + (line.height - line.size) / 2 + line.size * 0.22;
const isSpace = (token: Piece) => token.text !== undefined && /^ +$/.test(token.text);
const textblocks = (node: JSONContent): JSONContent[] =>
  node.type === "paragraph" || node.type === "heading" ? [node] : (node.content ?? []).flatMap(textblocks);

function piece(text: string, style: Style): Piece {
  const printable = encodable(style.font, text);
  return { style, text: printable, width: style.font.widthOfTextAtSize(printable, style.size) };
}

const splitCharacters = (piece: Piece): Piece[] => (piece.text ? [...piece.text].map((char) => ({ ...piece, text: char, width: piece.style.font.widthOfTextAtSize(char, piece.style.size) })) : [piece]);

const charsets = new WeakMap<PDFFont, Set<number>>();
/** Characters a font lacks fall back to a spelled-out form or their unaccented letter. */
function encodable(font: PDFFont, text: string) {
  let charset = charsets.get(font);
  if (!charset) charsets.set(font, (charset = new Set(font.getCharacterSet())));
  const drawable = (value: string) => [...value].every((char) => charset.has(char.codePointAt(0)!));
  return [...text]
    .map((char) => {
      if (drawable(char)) return char;
      if (char in SUBSTITUTES) return SUBSTITUTES[char];
      const plain = char.normalize("NFD").replace(/\p{M}/gu, "");
      if (plain && drawable(plain)) return plain;
      // Joiners and variation selectors have nothing to draw.
      return /[\p{M}​-‍︎️]/u.test(char) ? "" : "?";
    })
    .join("");
}

async function embedFonts(pdf: PDFDocument) {
  const embedAll = async (families: Record<Family, string[]>, embed: (name: string) => Promise<PDFFont>) => {
    const embedded = new Map<string, Promise<PDFFont>>();
    const once = (name: string) => embedded.get(name) ?? embedded.set(name, embed(name)).get(name)!;
    const entries = await Promise.all(Object.entries(families).map(async ([family, names]) => [family, await Promise.all(names.map(once))] as const));
    return Object.fromEntries(entries) as Record<Family, PDFFont[]>;
  };
  try {
    // Fetch every file before embedding any, so a failed download leaves no half-used fonts behind.
    const names = [...new Set(Object.values(NOTO).flat())];
    const files = new Map(await Promise.all(names.map(async (name) => {
      const response = await fetch(`/fonts/${name}.ttf`);
      if (!response.ok) throw new Error(`Font request failed with ${response.status}`);
      return [name, await response.arrayBuffer()] as const;
    })));
    pdf.registerFontkit(fontkit);
    return await embedAll(NOTO, (name) => pdf.embedFont(files.get(name)!, { subset: true }));
  } catch {
    return embedAll(STANDARD, (name) => pdf.embedFont(name));
  }
}

async function embedImages(pdf: PDFDocument, content: JSONContent) {
  const sources = new Set<string>();
  const visit = (node: JSONContent) => {
    if (node.type === "image" && node.attrs?.src) sources.add(String(node.attrs.src));
    const emoji = node.type === "emoji" && fluentEmojiUrl(String(node.attrs?.emoji));
    if (emoji) sources.add(emoji);
    node.content?.forEach(visit);
  };
  visit(content);
  // A picture that cannot be fetched or decoded falls back to its alt text.
  const entries = await Promise.all([...sources].map(async (src) => [src, await embedImage(pdf, src).catch(() => undefined)] as const));
  return new Map(entries.filter((entry): entry is readonly [string, PDFImage] => Boolean(entry[1])));
}

async function embedImage(pdf: PDFDocument, src: string) {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`Image request failed with ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return pdf.embedPng(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return pdf.embedJpg(bytes);
  // pdf-lib only reads PNG and JPEG, so WebP, GIF and the like go through a canvas.
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return pdf.embedPng(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
}
