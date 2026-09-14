const FLUENT_EMOJI_VERSION = "1.1.0";
const FLUENT_EMOJI_CDN = `https://unpkg.com/@lobehub/fluent-emoji-3d@${FLUENT_EMOJI_VERSION}/assets`;
const emojiPresentation = /\p{Emoji_Presentation}/u;

/* Fluent Emoji does not yet ship artwork for these Unicode 15.1–17 additions,
   family combinations and territory flags. Keeping the list beside the pinned
   artwork version makes coverage explicit and prevents broken image requests. */
const unavailableAssets = new Set([
  "1f642-200d-2194-fe0f",
  "1f642-200d-2195-fe0f",
  "1fae9",
  "1faea",
  "1faef",
  "1fac8",
  "1f6b6-200d-27a1-fe0f",
  "1f6b6-200d-2640-fe0f-200d-27a1-fe0f",
  "1f6b6-200d-2642-fe0f-200d-27a1-fe0f",
  "1f9ce-200d-27a1-fe0f",
  "1f9ce-200d-2640-fe0f-200d-27a1-fe0f",
  "1f9ce-200d-2642-fe0f-200d-27a1-fe0f",
  "1f9d1-200d-1f9af-200d-27a1-fe0f",
  "1f468-200d-1f9af-200d-27a1-fe0f",
  "1f469-200d-1f9af-200d-27a1-fe0f",
  "1f9d1-200d-1f9bc-200d-27a1-fe0f",
  "1f468-200d-1f9bc-200d-27a1-fe0f",
  "1f469-200d-1f9bc-200d-27a1-fe0f",
  "1f9d1-200d-1f9bd-200d-27a1-fe0f",
  "1f468-200d-1f9bd-200d-27a1-fe0f",
  "1f469-200d-1f9bd-200d-27a1-fe0f",
  "1f3c3-200d-27a1-fe0f",
  "1f3c3-200d-2640-fe0f-200d-27a1-fe0f",
  "1f3c3-200d-2642-fe0f-200d-27a1-fe0f",
  "1f9d1-200d-1fa70",
  "1f468-200d-1f468-200d-1f467-200d-1f466",
  "1f469-200d-1f469-200d-1f467-200d-1f466",
  "1f9d1-200d-1f9d1-200d-1f9d2",
  "1f9d1-200d-1f9d1-200d-1f9d2-200d-1f9d2",
  "1f9d1-200d-1f9d2",
  "1f9d1-200d-1f9d2-200d-1f9d2",
  "1fac6",
  "1f426-200d-1f525",
  "1facd",
  "1fabe",
  "1f34b-200d-1f7e9",
  "1f344-200d-1f7eb",
  "1fadc",
  "1f6d8",
  "1fa8a",
  "1fa89",
  "1fa8e",
  "26d3-fe0f-200d-1f4a5",
  "1fa8f",
  "1fadf",
  "1f1e7-1f1f1",
  "1f1e7-1f1f6",
  "1f1e7-1f1fb",
  "1f1e8-1f1f5",
  "1f1e8-1f1f6",
  "1f1e9-1f1ec",
  "1f1ea-1f1e6",
  "1f1ed-1f1f2",
  "1f1f2-1f1eb",
  "1f1f7-1f1ea",
  "1f1f8-1f1ef",
  "1f1f9-1f1e9",
  "1f1f9-1f1eb",
  "1f1fa-1f1f2",
  "1f3f4-e0067-e0062-e0065-e006e-e0067-e007f",
  "1f3f4-e0067-e0062-e0073-e0063-e0074-e007f",
  "1f3f4-e0067-e0062-e0077-e006c-e0073-e007f",
]);

/**
 * Converts Unicode emoji to the filename convention used by Fluent Emoji.
 * Variation selectors are only needed for characters whose default display is
 * text; removing redundant selectors keeps default emoji filenames canonical.
 */
export function fluentEmojiAssetKey(emoji: string): string {
  const characters = Array.from(emoji);

  return characters
    .filter(
      (character, index) =>
        character !== "\uFE0F" ||
        !emojiPresentation.test(characters[index - 1] ?? ""),
    )
    .map((character) => character.codePointAt(0)?.toString(16))
    .filter(Boolean)
    .join("-");
}

export function fluentEmojiUrl(emoji: string): string | undefined {
  const assetKey = fluentEmojiAssetKey(emoji);
  if (!assetKey || unavailableAssets.has(assetKey)) return undefined;

  return `${FLUENT_EMOJI_CDN}/${assetKey}.webp`;
}
