import { router } from "expo-router";
import { useState, type ReactElement } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { getTemplate } from "@/lib/templates";
import { usePalette } from "~/lib/theme";
import { useWorkspace, type Folder, type Note } from "~/lib/workspace";
import { NameDialog } from "./name-dialog";

export type Item = { kind: "folder"; folder: Folder } | { kind: "note"; note: Note };

const failed = (error: unknown) => Alert.alert("Couldn’t save", error instanceof Error ? error.message : String(error));

/** Folders and notes; tap opens, long press renames or deletes. */
export function ItemList({ items, header, empty }: { items: Item[]; header?: ReactElement; empty?: ReactElement }) {
  const palette = usePalette();
  const { writeFolder, writeNote } = useWorkspace();
  const [renaming, setRenaming] = useState<Item | null>(null);

  function actions(item: Item) {
    const name = item.kind === "folder" ? item.folder.name : item.note.title || "Untitled";
    Alert.alert(name, undefined, [
      { text: "Rename", onPress: () => setRenaming(item) },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          Alert.alert(`Delete “${name}”?`, item.kind === "folder" ? "Everything inside it is deleted too." : undefined, [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () =>
                void (item.kind === "folder"
                  ? writeFolder({ id: item.folder.id, deleted: true })
                  : writeNote({ id: item.note.id, deleted: true })
                ).catch(failed),
            },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <>
      <FlatList
        data={items}
        keyExtractor={(item) => (item.kind === "folder" ? item.folder.id : item.note.id)}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 40 }}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: palette.border }]} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              router.push(item.kind === "folder" ? `/folder/${item.folder.id}` : `/note/${item.note.id}`)
            }
            onLongPress={() => actions(item)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.border }]}
          >
            <Text style={[styles.icon, { color: item.kind === "folder" ? palette.accent : palette.muted }]}>
              {item.kind === "folder" ? "▣" : item.note.templateKey ? "☰" : "▤"}
            </Text>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.name, { color: palette.text }]}>
                {item.kind === "folder" ? item.folder.name : item.note.title || "Untitled"}
              </Text>
              {item.kind === "note" && (
                <Text numberOfLines={1} style={[styles.detail, { color: palette.muted }]}>
                  {getTemplate(item.note.templateKey)?.name ?? (item.note.excerpt || "No text yet")}
                </Text>
              )}
            </View>
          </Pressable>
        )}
      />
      <NameDialog
        open={!!renaming}
        title={renaming?.kind === "folder" ? "Rename folder" : "Rename note"}
        initial={renaming ? (renaming.kind === "folder" ? renaming.folder.name : renaming.note.title) : ""}
        action="Rename"
        onClose={() => setRenaming(null)}
        onSubmit={(name) => {
          if (!renaming) return;
          void (renaming.kind === "folder"
            ? writeFolder({ id: renaming.folder.id, name })
            : writeNote({ id: renaming.note.id, title: name })
          ).catch(failed);
        }}
      />
    </>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const palette = usePalette();
  return <Text style={[styles.section, { color: palette.muted }]}>{children}</Text>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  const palette = usePalette();
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.emptyBody, { color: palette.muted }]}>{body}</Text>
    </View>
  );
}

export { failed };

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  icon: { fontSize: 20, width: 24, textAlign: "center" },
  name: { fontSize: 17, fontWeight: "500" },
  detail: { fontSize: 14, marginTop: 2 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 58 },
  section: { fontSize: 13, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 6 },
  empty: { padding: 32, gap: 8, alignItems: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "600" },
  emptyBody: { fontSize: 15, textAlign: "center", lineHeight: 21 },
});
