/** Formatting the native toolbar can apply; each is also reported back while active. */
export const COMMANDS = ["bold", "italic", "strike", "heading2", "heading3", "taskList", "bulletList", "orderedList", "blockquote", "codeBlock", "undo", "redo"] as const;
export type Command = (typeof COMMANDS)[number];
