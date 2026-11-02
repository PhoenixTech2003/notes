import { useMemo, useState } from "react";
import { TextInput, View } from "react-native";
import { EmptyState, ItemList } from "~/components/item-list";
import { usePalette } from "~/lib/theme";
import { isLive, useWorkspace } from "~/lib/workspace";

/** Searches titles and text of every note this phone has synced. */
export default function Search() {
  const palette = usePalette();
  const { folders, notes } = useWorkspace();
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return Object.values(notes)
      .filter((note) => !note.deleted && isLive(folders, note.folderId))
      .filter((note) => {
        const text = `${note.title} ${note.searchText}`.toLowerCase();
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 100)
      .map((note) => ({ kind: "note" as const, note }));
  }, [folders, notes, query]);

  return (
    <View style={{ flex: 1 }}>
      <TextInput
        autoFocus
        value={query}
        onChangeText={setQuery}
        placeholder="Search notes"
        placeholderTextColor={palette.muted}
        clearButtonMode="while-editing"
        style={{ margin: 16, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: palette.text, backgroundColor: palette.surface }}
      />
      <ItemList items={results} empty={query ? <EmptyState title="No matches" body="Try fewer or different words." /> : undefined} />
    </View>
  );
}
