import { router } from "expo-router";
import { FolderPlus, Plus } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { FolderRow } from "~/components/index-row";
import { Screen } from "~/components/screen";
import { Button, EmptyState, IconButton, SearchBar } from "~/components/ui";
import { useFolderContents, useWorkspace } from "~/lib/workspace";

const create = () => router.push({ pathname: "/name", params: { kind: "folder" } });

export default function Folders() {
  const { ready } = useWorkspace();
  const { folders } = useFolderContents(null);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const shown = term ? folders.filter((folder) => folder.name.toLowerCase().includes(term)) : folders;

  return (
    <Screen
      title="Folders"
      subtitle={`${folders.length} ${folders.length === 1 ? "folder" : "folders"}${term ? ` matching “${search.trim()}”` : ""}`}
      toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Search folders" />}
      actions={<IconButton icon={Plus} tone="primary" label="New folder" onPress={create} />}
    >
      {!ready ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title={term ? "No matches" : "No folders yet"}
          body={term ? "Try a different search." : "Notes live inside folders. Create one, then add notes or more folders to it."}
          action={term ? undefined : <Button label="Create a folder" onPress={create} />}
        />
      ) : (
        <View style={{ gap: 12 }}>
          {shown.map((folder) => (
            <FolderRow key={folder.id} folder={folder} />
          ))}
        </View>
      )}
    </Screen>
  );
}
