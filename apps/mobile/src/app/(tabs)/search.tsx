import { SearchX, TextSearch } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { NoteRow } from "~/components/index-row";
import { Screen } from "~/components/screen";
import { EmptyState, SearchBar } from "~/components/ui";
import { isLive, useWorkspace } from "~/lib/workspace";

/** Searches the titles and text of every note. */
export default function Search() {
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
      .slice(0, 100);
  }, [folders, notes, query]);

  return (
    <Screen
      title="Search"
      subtitle={query.trim() ? `${results.length} ${results.length === 1 ? "note" : "notes"} matching “${query.trim()}”` : "Find any note by its title or text"}
      toolbar={<SearchBar value={query} onChange={setQuery} placeholder="Search notes" />}
    >
      {!query.trim() ? (
        <EmptyState icon={TextSearch} title="Search your notes" body="Type a few words from a note’s title or text." />
      ) : results.length === 0 ? (
        <EmptyState icon={SearchX} title="No matches" body="Try fewer or different words." />
      ) : (
        <View style={{ gap: 12 }}>
          {results.map((note) => (
            <NoteRow key={note.id} note={note} folderName={folders[note.folderId]?.name} />
          ))}
        </View>
      )}
    </Screen>
  );
}
