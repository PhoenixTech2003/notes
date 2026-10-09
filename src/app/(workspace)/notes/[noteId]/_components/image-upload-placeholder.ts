import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

type PlaceholderMeta =
  | { add: { id: string; pos: number; sizes: ImageSize[] } }
  | { remove: { id: string } };

export type ImageSize = { width: number; height: number };

const imageUploadKey = new PluginKey<DecorationSet>("imageUploadPlaceholder");

/**
 * Shows a skeleton where pictures being uploaded will land. The skeletons are
 * decorations, so they never reach the synced document and follow edits made
 * around them while the upload runs.
 */
export const ImageUploadPlaceholder = Extension.create({
  name: "imageUploadPlaceholder",
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key: imageUploadKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          set = set.map(tr.mapping, tr.doc);
          const meta = tr.getMeta(imageUploadKey) as
            PlaceholderMeta | undefined;
          if (meta && "add" in meta) {
            const { id, pos, sizes } = meta.add;
            return set.add(tr.doc, [
              Decoration.widget(pos, () => skeletons(sizes), { id }),
            ]);
          }
          if (meta && "remove" in meta) {
            return set.remove(
              set.find(
                undefined,
                undefined,
                (spec) => spec.id === meta.remove.id,
              ),
            );
          }
          return set;
        },
      },
      props: {
        decorations: (state) => imageUploadKey.getState(state),
      },
    }),
  ],
});

/** Shows skeletons in place of the range, which is removed. */
export function showUploadPlaceholder(
  editor: Editor,
  id: string,
  at: { from: number; to: number },
  sizes: ImageSize[],
) {
  const tr = editor.state.tr.delete(at.from, at.to);
  const meta: PlaceholderMeta = { add: { id, pos: at.from, sizes } };
  editor.view.dispatch(tr.setMeta(imageUploadKey, meta));
}

/** Removes the skeletons and returns where they sat, or null if they are gone. */
export function takeUploadPlaceholder(editor: Editor, id: string) {
  const found = imageUploadKey
    .getState(editor.state)
    ?.find(undefined, undefined, (spec) => spec.id === id);
  const meta: PlaceholderMeta = { remove: { id } };
  editor.view.dispatch(editor.state.tr.setMeta(imageUploadKey, meta));
  return found?.length ? found[0].from : null;
}

/** Reads a picture's size so its skeleton takes the same space it will. */
export async function readImageSize(file: File): Promise<ImageSize> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: 640, height: 360 };
  }
}

function skeletons(sizes: ImageSize[]) {
  const wrapper = document.createElement("span");
  wrapper.className = "image-upload-placeholder";
  wrapper.contentEditable = "false";
  wrapper.setAttribute("role", "status");
  wrapper.setAttribute("aria-label", "Adding picture");
  for (const { width, height } of sizes) {
    const block = document.createElement("span");
    // Matches the Skeleton component's shimmer.
    block.className =
      "animate-shimmer rounded-md bg-foreground/7 bg-linear-to-r from-transparent via-white/60 to-transparent bg-fixed bg-no-repeat [background-size:100vw_100%] motion-reduce:animate-none dark:via-white/6";
    block.style.width = `${width}px`;
    block.style.aspectRatio = `${width} / ${height}`;
    wrapper.append(block);
  }
  return wrapper;
}
