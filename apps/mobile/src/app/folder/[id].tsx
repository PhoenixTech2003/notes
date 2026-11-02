import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { EmptyState, failed, ItemList, type Item } from "~/components/item-list";
import { NameDialog } from "~/components/name-dialog";
import { uuid } from "~/lib/crypto";
import { usePalette } from "~/lib/theme";
import { isLive, useFolderContents, useWorkspace } from "~/lib/workspace";

export default function FolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const palette = usePalette();
  const { ready, folders, writeFolder, writeNote } = useWorkspace();
  const contents = useFolderContents(id);
  const [creating, setCreating] = useState(false);
  const folder = folders[id];
  const items: Item[] = [
    ...contents.folders.map((folder) => ({ kind: "folder" as const, folder })),
    ...contents.notes.map((note) => ({ kind: "note" as const, note })),
  ];

  function newNote(templateKey: string | null) {
    const noteId = uuid();
    void writeNote({ id: noteId, folderId: id, title: "", templateKey }).catch(failed);
    router.push(`/note/${noteId}`);
  }

  if (ready && !isLive(folders, id)) return <EmptyState title="Folder not found" body="It may have been deleted on another device." />;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: folder?.name ?? "",
          headerRight: () => (
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert("New", undefined, [
                  { text: "Note", onPress: () => newNote(null) },
                  { text: "Brainstorming note", onPress: () => newNote("brainstorming") },
                  { text: "Folder", onPress: () => setCreating(true) },
                  { text: "Cancel", style: "cancel" },
                ])
              }
            >
              <Text style={{ color: palette.accent, fontSize: 16, fontWeight: "600" }}>New</Text>
            </Pressable>
          ),
        }}
      />
      <ItemList items={items} empty={<EmptyState title="Nothing here yet" body="Tap New to add a note or a folder." />} />
      <NameDialog
        open={creating}
        title="New folder"
        action="Create"
        onClose={() => setCreating(false)}
        onSubmit={(name) => void writeFolder({ id: uuid(), name, parentId: id }).catch(failed)}
      />
    </View>
  );
}
