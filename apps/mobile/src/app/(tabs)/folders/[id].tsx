import { router, useLocalSearchParams } from "expo-router";
import { FilePlus, FolderX, Plus } from "lucide-react-native";
import { View } from "react-native";
import { FolderRow, NoteRow } from "~/components/index-row";
import { Screen } from "~/components/screen";
import { Button, Caption, EmptyState, IconButton } from "~/components/ui";
import { uuid } from "~/lib/crypto";
import { showDialog, showError } from "~/lib/ui-state";
import { isLive, useFolderContents, useWorkspace } from "~/lib/workspace";

export default function FolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, folders, writeNote } = useWorkspace();
  const contents = useFolderContents(id);
  const folder = folders[id];

  function newNote(templateKey: string | null) {
    const noteId = uuid();
    writeNote({ id: noteId, folderId: id, title: "", templateKey }).catch(showError);
    router.push({ pathname: "/note/[id]", params: { id: noteId } });
  }
  const add = () =>
    showDialog("Add to this folder", undefined, [
      { text: "Note", onPress: () => newNote(null) },
      { text: "Brainstorming note", onPress: () => newNote("brainstorming") },
      { text: "Folder", onPress: () => router.push({ pathname: "/name", params: { kind: "folder", parentId: id } }) },
      { text: "Cancel", style: "cancel" },
    ]);

  if (ready && (!folder || !isLive(folders, id)))
    return (
      <Screen title="Not found" back>
        <EmptyState icon={FolderX} title="This folder is gone" body="It may have been deleted on another device." />
      </Screen>
    );

  const count = contents.folders.length + contents.notes.length;
  return (
    <Screen
      back
      title={folder?.name ?? ""}
      subtitle={[
        contents.folders.length ? `${contents.folders.length} ${contents.folders.length === 1 ? "folder" : "folders"}` : null,
        `${contents.notes.length} ${contents.notes.length === 1 ? "note" : "notes"}`,
      ]
        .filter(Boolean)
        .join("  /  ")}
      actions={<IconButton icon={Plus} tone="primary" label="Add to this folder" onPress={add} />}
    >
      {count === 0 ? (
        <EmptyState icon={FilePlus} title="Nothing here yet" body="Add a note, a brainstorming list or another folder." action={<Button label="Add something" onPress={add} />} />
      ) : (
        <View style={{ gap: 12 }}>
          {contents.folders.length > 0 && <Caption style={{ textTransform: "uppercase", letterSpacing: 2, paddingLeft: 4 }}>Folders</Caption>}
          {contents.folders.map((child) => (
            <FolderRow key={child.id} folder={child} />
          ))}
          {contents.notes.length > 0 && (
            <Caption style={{ textTransform: "uppercase", letterSpacing: 2, paddingLeft: 4, marginTop: contents.folders.length ? 12 : 0 }}>Notes</Caption>
          )}
          {contents.notes.map((note) => (
            <NoteRow key={note.id} note={note} />
          ))}
        </View>
      )}
    </Screen>
  );
}
