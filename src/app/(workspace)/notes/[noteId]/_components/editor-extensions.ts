import StarterKit from "@tiptap/starter-kit";
import { CharacterCount, Focus, Placeholder } from "@tiptap/extensions";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import Image from "@tiptap/extension-image";
import Youtube from "@tiptap/extension-youtube";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Typography from "@tiptap/extension-typography";
import { FindAndReplace } from "@tiptap/extension-find-and-replace";
import {
  Extension,
  mergeAttributes,
  Node,
  textblockTypeInputRule,
  type ChainedCommands,
} from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { common, createLowlight } from "lowlight";
import { fluentEmojiUrl } from "@/lib/emoji";
import { fragmentToPlainText } from "./clipboard-text";

const lowlight = createLowlight(common);

const MarkdownShortcuts = Extension.create({
  name: "markdownShortcuts",

  addInputRules() {
    return [
      // The note title owns H1; a single # starts the largest body heading.
      textblockTypeInputRule({
        find: /^#\s$/,
        type: this.editor.schema.nodes.heading,
        getAttributes: { level: 2 },
      }),
    ];
  },
});

/**
 * Pasted pages style nearly every run of text. Each styled span becomes its
 * own piece of the synced note, which every keystroke has to walk, and fixed
 * colours ignore dark mode. Spans keep only the theme colours notes can set.
 */
export function cleanPastedHtml(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll<HTMLElement>("span[style]").forEach((span) => {
    const colour = span.style.color;
    if (colour.startsWith("var(--text-")) span.setAttribute("style", `color: ${colour}`);
    else span.removeAttribute("style");
  });
  return template.innerHTML;
}

const PastedStyles = Extension.create({
  name: "pastedStyles",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPastedHTML: cleanPastedHtml,
          // The default joins every block with a blank line, so lists pasted
          // into WhatsApp and similar apps come out double spaced.
          clipboardTextSerializer: (slice) => fragmentToPlainText(slice.content),
        },
      }),
    ];
  },
});

const StandardEmoji = Node.create({
  name: "emoji",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      emoji: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-emoji"),
        renderHTML: (attributes) => ({ "data-emoji": attributes.emoji }),
      },
      label: {
        default: "emoji",
        parseHTML: (element) => element.getAttribute("data-emoji-label"),
        renderHTML: (attributes) => ({
          "data-emoji-label": attributes.label,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="emoji"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attributes = mergeAttributes(HTMLAttributes, {
      "data-type": "emoji",
      class: "standard-emoji",
      role: "img",
      "aria-label": node.attrs.label,
    });
    const artworkUrl = fluentEmojiUrl(node.attrs.emoji as string);

    if (!artworkUrl) {
      return ["span", attributes, node.attrs.emoji as string];
    }

    return [
      "span",
      attributes,
      ["img", { src: artworkUrl, alt: "", draggable: "false" }],
    ];
  },

  renderText({ node }) {
    return node.attrs.emoji as string;
  },
});

/** Starts a new page in exported PDFs and prints; shown as a labelled dashed line. */
const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,

  parseHTML() {
    return [{ tag: 'div[data-type="page-break"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "page-break", class: "page-break" }), ["span", "Page break"]];
  },
});

export const CODE_LANGUAGES = [
  { value: "plaintext", label: "Plain text" },
  { value: "bash", label: "Shell" },
  { value: "json", label: "JSON" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "xml", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "sql", label: "SQL" },
  { value: "python", label: "Python" },
] as const;

// CSS variables, so coloured text follows the light or dark theme.
export const TEXT_COLOURS = [
  { value: "", label: "Default" },
  { value: "var(--text-blue)", label: "Blue" },
  { value: "var(--text-red)", label: "Red" },
  { value: "var(--text-green)", label: "Green" },
  { value: "var(--text-ochre)", label: "Ochre" },
  { value: "var(--text-grey)", label: "Grey" },
] as const;

type TableAction = {
  label: string;
  command: (chain: ChainedCommands) => ChainedCommands;
};

export const TABLE_ACTION_GROUPS: TableAction[][] = [
  [
    { label: "Row above", command: (chain) => chain.addRowBefore() },
    { label: "Row below", command: (chain) => chain.addRowAfter() },
    { label: "Delete row", command: (chain) => chain.deleteRow() },
  ],
  [
    { label: "Column left", command: (chain) => chain.addColumnBefore() },
    { label: "Column right", command: (chain) => chain.addColumnAfter() },
    { label: "Delete column", command: (chain) => chain.deleteColumn() },
  ],
  [
    { label: "Header row", command: (chain) => chain.toggleHeaderRow() },
    { label: "Merge or split", command: (chain) => chain.mergeOrSplit() },
    { label: "Delete table", command: (chain) => chain.deleteTable() },
  ],
];

/**
 * Everything a note can contain. H1 is left out because the note title plays
 * that role, so headings inside a note start at H2.
 */
export const editorExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    // Replaced below by the highlighting version.
    codeBlock: false,
    link: {
      openOnClick: false,
      autolink: true,
      markdownLinks: true,
      defaultProtocol: "https",
      HTMLAttributes: { rel: "noreferrer noopener", target: "_blank" },
    },
  }),
  MarkdownShortcuts,
  PastedStyles,
  CodeBlockLowlight.configure({ lowlight, defaultLanguage: "plaintext" }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: true } }),
  TextStyle,
  Color,
  Highlight,
  Subscript,
  Superscript,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  Image.configure({
    allowBase64: true,
    resize: {
      enabled: true,
      minWidth: 160,
      minHeight: 90,
      alwaysPreserveAspectRatio: true,
    },
  }),
  Youtube.configure({
    controls: true,
    nocookie: true,
    width: 640,
    height: 360,
  }),
  Typography,
  Placeholder.configure({
    placeholder: ({ editor }) => (editor.isEmpty ? "Start writing…" : ""),
  }),
  // Marks the block the cursor is in, so the margin can point at it.
  Focus.configure({ className: "has-focus", mode: "shallowest" }),
  CharacterCount,
  // Result highlight styles live in globals.css.
  FindAndReplace.configure({ injectCSS: false }),
  StandardEmoji,
  PageBreak,
];
