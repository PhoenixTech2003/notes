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

/** Saves generated file contents through the browser's download flow. */
export function downloadFile(data: Uint8Array | string, fileName: string, type: string) {
  const part = typeof data === "string" ? data : new Uint8Array(data)
  const url = URL.createObjectURL(new Blob([part], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

/** Saves generated PDF bytes through the browser's download flow. */
export function downloadPdf(bytes: Uint8Array, name: string) {
  downloadFile(bytes, `${name}.pdf`, "application/pdf")
}
