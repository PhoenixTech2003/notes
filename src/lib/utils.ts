export { cn } from "cn"

export function pluralize(count: number, word: string) {
  return `${count.toLocaleString("en")} ${count === 1 ? word : `${word}s`}`
}

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
}

/** Plain text from a note's HTML, for excerpts and search. */
export function htmlToText(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim()
}
