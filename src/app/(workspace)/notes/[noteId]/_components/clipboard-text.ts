import type { Fragment, Node as PmNode } from "@tiptap/pm/model";

/**
 * Plain text for the clipboard that chat apps, email and text fields all read
 * the same way: list items on consecutive lines with `-`, `1.` or ☐/☑ markers,
 * and a single blank line only between paragraphs and other blocks.
 */
export function fragmentToPlainText(fragment: Fragment) {
  if (fragment.firstChild?.isInline) return inlineText(fragment);
  return blocks(fragment).join("\n\n");
}

function blocks(fragment: Fragment) {
  const out: string[] = [];
  fragment.forEach((node) => {
    const text = block(node);
    if (text !== null) out.push(text);
  });
  return out;
}

function block(node: PmNode): string | null {
  switch (node.type.name) {
    case "bulletList":
    case "orderedList":
    case "taskList":
      return list(node);
    case "blockquote":
      return prefixLines(blocks(node.content).join("\n\n"), "> ");
    case "codeBlock":
      return node.textContent;
    case "horizontalRule":
      return "---";
    case "table":
      return table(node);
    case "youtube":
      return (node.attrs.src as string | null) ?? null;
    case "image":
    case "pageBreak":
      return null;
    default:
      return node.isTextblock ? inlineText(node.content) : blocks(node.content).join("\n\n");
  }
}

function list(node: PmNode) {
  const start = (node.attrs.start as number | undefined) ?? 1;
  const items: string[] = [];
  node.forEach((item, _offset, index) => {
    const marker =
      node.type.name === "orderedList"
        ? `${start + index}. `
        : node.type.name === "taskList"
          ? item.attrs.checked ? "☑ " : "☐ "
          : "- ";
    // Paragraphs inside one item stay together; nested lists sit indented below.
    const body = blocks(item.content).join("\n");
    items.push(marker + prefixLines(body, " ".repeat(marker.length), false));
  });
  return items.join("\n");
}

function table(node: PmNode) {
  const rows: string[] = [];
  node.forEach((row) => {
    const cells: string[] = [];
    row.forEach((cell) => cells.push(blocks(cell.content).join(" ").replace(/\n/g, " ")));
    rows.push(cells.join(" | "));
  });
  return rows.join("\n");
}

function inlineText(fragment: Fragment) {
  let text = "";
  fragment.forEach((node) => {
    if (node.isText) text += node.text;
    else if (node.type.name === "hardBreak") text += "\n";
    else if (node.type.name === "emoji") text += (node.attrs.emoji as string | null) ?? "";
  });
  return text;
}

function prefixLines(text: string, prefix: string, first = true) {
  return text
    .split("\n")
    .map((line, i) => (i === 0 && !first) || line === "" ? line : prefix + line)
    .join("\n");
}
