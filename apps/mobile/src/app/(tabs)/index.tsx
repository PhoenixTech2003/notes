import { router } from "expo-router";
import { Clock, FolderPlus } from "lucide-react-native";
import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { NoteRow } from "~/components/index-row";
import { Screen } from "~/components/screen";
import { Button, EmptyState } from "~/components/ui";
import { isLive, useWorkspace } from "~/lib/workspace";

/** The notes changed most recently, wherever they live. */
export default function Recent() {
  const { ready, folders, notes } = useWorkspace();
  const recent = useMemo(
    () =>
      Object.values(notes)
        .filter((note) => !note.deleted && isLive(folders, note.folderId))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 30),
    [folders, notes],
  );
  const hasFolders = Object.values(folders).some((folder) => !folder.deleted);

  return (
    <Screen title="Recent" subtitle={recent.length ? "The notes you changed most recently" : "Somewhere to keep what you’re thinking"}>
      {!ready ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : recent.length === 0 ? (
        <EmptyState
          icon={hasFolders ? Clock : FolderPlus}
          title={hasFolders ? "No notes yet" : "Start with a folder"}
          body={hasFolders ? "Open a folder and add a note — it shows up here." : "Notes live inside folders. Create one, then add notes or more folders to it."}
          action={
            hasFolders ? (
              <Button label="Open folders" onPress={() => router.navigate("/folders")} />
            ) : (
              <Button label="Create a folder" onPress={() => router.push({ pathname: "/name", params: { kind: "folder" } })} />
            )
          }
        />
      ) : (
        <View style={{ gap: 12 }}>
          {recent.map((note) => (
            <NoteRow key={note.id} note={note} folderName={folders[note.folderId]?.name} />
          ))}
        </View>
      )}
    </Screen>
  );
}
