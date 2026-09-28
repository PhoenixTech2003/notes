/**
 * Opens the browser's print dialog for a note, where "Save as PDF" produces the
 * file. The note renders in a hidden frame that reuses the app's stylesheets,
 * so the PDF matches the editor without the toolbar, sidebar or dark theme.
 */
export async function exportNotePdf(title: string, html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')]
      .map((node) => node.outerHTML)
      .join("");
    doc.open();
    doc.write(`<!doctype html><html><head><base href="${location.origin}/"><title></title>${styles}<style>
      @page { margin: 18mm 16mm; }
      body { background: #fff; color: #000; }
      .tiptap { min-height: 0; }
      .tiptap pre, .tiptap img, .tiptap table, .tiptap blockquote { break-inside: avoid; }
      .tiptap h2, .tiptap h3, .tiptap h4 { break-after: avoid; }
    </style></head><body><main><h1 class="font-serif text-4xl leading-tight font-semibold tracking-tight"></h1><div class="tiptap"></div></main></body></html>`);
    doc.close();
    // Match the app's font variables but never its dark theme.
    doc.documentElement.className = document.documentElement.className.replace(/\bdark\b/, "");
    // The title also becomes the PDF's suggested file name.
    doc.title = title || "Untitled";
    doc.querySelector("h1")!.textContent = title || "Untitled";
    doc.querySelector(".tiptap")!.innerHTML = html;
    await Promise.all([
      ...[...doc.querySelectorAll("link, img")].map(waitForLoad),
      doc.fonts.ready,
    ]);
    const win = frame.contentWindow!;
    // Removing the frame while the dialog is open would cancel it.
    win.addEventListener("afterprint", () => frame.remove(), { once: true });
    win.focus();
    win.print();
  } catch (cause) {
    frame.remove();
    throw cause;
  }
}

function waitForLoad(node: Element) {
  if (node instanceof HTMLImageElement && node.complete) return;
  if (node instanceof HTMLLinkElement && node.sheet) return;
  return new Promise((resolve) => {
    node.addEventListener("load", resolve, { once: true });
    node.addEventListener("error", resolve, { once: true });
  });
}
