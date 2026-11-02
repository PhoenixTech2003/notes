import { router, Stack } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { EmptyState, failed, ItemList, SectionTitle, type Item } from "~/components/item-list";
import { NameDialog } from "~/components/name-dialog";
import { uuid } from "~/lib/crypto";
import { useSession } from "~/lib/session";
import { usePalette } from "~/lib/theme";
import { isLive, useFolderContents, useWorkspace } from "~/lib/workspace";

export default function Home() {
  const palette = usePalette();
  const { signOut } = useSession();
  const { ready, folders, notes, writeFolder } = useWorkspace();
  const root = useFolderContents(null);
  const [creating, setCreating] = useState(false);
  const recent = useMemo(
    () =>
      Object.values(notes)
        .filter((note) => !note.deleted && isLive(folders, note.folderId))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 8),
    [folders, notes],
  );
  const items: Item[] = [...root.folders.map((folder) => ({ kind: "folder" as const, folder })), ...recent.map((note) => ({ kind: "note" as const, note }))];

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable
              hitSlop={8}
              onPress={() => Alert.alert("Sign out?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: () => void signOut() }])}
            >
              <Text style={{ color: palette.muted, fontSize: 16 }}>Sign out</Text>
            </Pressable>
          ),
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 18 }}>
              <Pressable hitSlop={8} onPress={() => router.push("/search")}>
                <Text style={{ color: palette.accent, fontSize: 16 }}>Search</Text>
              </Pressable>
              <Pressable hitSlop={8} onPress={() => setCreating(true)}>
                <Text style={{ color: palette.accent, fontSize: 16, fontWeight: "600" }}>New folder</Text>
              </Pressable>
            </View>
          ),
        }}
      />
      {!ready ? (
        <ActivityIndicator style={{ marginTop: 48 }} />
      ) : (
        <ItemList
          items={items}
          header={root.folders.length ? <SectionTitle>Folders</SectionTitle> : undefined}
          empty={<EmptyState title="Start with a folder" body="Notes live inside folders. Create one, then add notes or more folders to it." />}
        />
      )}
      <NameDialog
        open={creating}
        title="New folder"
        action="Create"
        onClose={() => setCreating(false)}
        onSubmit={(name) => void writeFolder({ id: uuid(), name, parentId: null }).catch(failed)}
      />
    </View>
  );
}
