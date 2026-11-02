import { formatDistanceToNowStrict } from "date-fns";
import { router, type Href } from "expo-router";
import { ChevronRight, FileText, Folder, ListTodo, MoreHorizontal, NotebookPen, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { getTemplate } from "@/lib/templates";
import { Text } from "./ui";
import { showDialog, showError, showToast } from "~/lib/ui-state";
import { fonts, useTheme } from "~/lib/theme";
import { useWorkspace, type Folder as FolderRecord, type Note } from "~/lib/workspace";

/**
 * A folder or note: icon, title, a detail line and when it last changed.
 * Rename and delete live behind the ⋯ button (or a long press).
 */
function Row({ icon: Icon, title, detail, href, onRename, onDelete, deleteMessage }: {
  icon: LucideIcon;
  title: string;
  detail: string;
  href: Href;
  onRename: () => void;
  onDelete: () => Promise<void>;
  deleteMessage: string;
}) {
  const theme = useTheme();
  const menu = () =>
    showDialog(title, undefined, [
      { text: "Rename", onPress: onRename },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          showDialog(`Delete ${title}?`, deleteMessage, [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => void onDelete().catch(showError) },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  return (
    <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)} layout={LinearTransition.duration(220)}>
      <Pressable
        onPress={() => router.push(href)}
        onLongPress={menu}
        style={({ pressed }) => [styles.row, { borderColor: theme.hairline, backgroundColor: pressed ? theme.muted : theme.card }]}
      >
        <View style={[styles.icon, { backgroundColor: theme.muted }]}>
          <Icon size={22} strokeWidth={1.5} color={theme.mutedForeground} />
        </View>
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
          <Text numberOfLines={1} style={[styles.detail, { color: theme.mutedForeground }]}>
            {detail}
          </Text>
        </View>
        <Pressable onPress={menu} hitSlop={8} accessibilityLabel={`${title} options`} style={{ padding: 8 }}>
          <MoreHorizontal size={18} color={theme.mutedForeground} />
        </Pressable>
        <ChevronRight size={18} color={theme.mutedForeground} />
      </Pressable>
    </Animated.View>
  );
}

const ago = (time: number) => formatDistanceToNowStrict(time, { addSuffix: true });
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

export function FolderRow({ folder }: { folder: FolderRecord }) {
  const { folders, notes, writeFolder } = useWorkspace();
  const subfolders = Object.values(folders).filter((other) => !other.deleted && other.parentId === folder.id).length;
  const inside = Object.values(notes).filter((note) => !note.deleted && note.folderId === folder.id).length;
  return (
    <Row
      icon={Folder}
      title={folder.name}
      detail={[subfolders ? plural(subfolders, "folder") : null, plural(inside, "note"), ago(folder.updatedAt)].filter(Boolean).join(" · ")}
      href={{ pathname: "/folders/[id]", params: { id: folder.id } }}
      onRename={() => router.push({ pathname: "/name", params: { kind: "folder", id: folder.id } })}
      onDelete={() => writeFolder({ id: folder.id, deleted: true }).then(() => showToast("Folder deleted"))}
      deleteMessage="Its notes and folders are deleted too. This cannot be undone."
    />
  );
}

export function NoteRow({ note, folderName }: { note: Note; folderName?: string }) {
  const { writeNote } = useWorkspace();
  const template = getTemplate(note.templateKey);
  const icon = template?.kind === "tasks" ? ListTodo : template ? NotebookPen : FileText;
  const what = template?.name ?? (note.excerpt || "No text yet");
  return (
    <Row
      icon={icon}
      title={note.title || "Untitled"}
      detail={[folderName, what, ago(note.updatedAt)].filter(Boolean).join(" · ")}
      href={{ pathname: "/note/[id]", params: { id: note.id } }}
      onRename={() => router.push({ pathname: "/name", params: { kind: "note", id: note.id } })}
      onDelete={() => writeNote({ id: note.id, deleted: true }).then(() => showToast("Note deleted"))}
      deleteMessage="This cannot be undone."
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 24, borderWidth: 1, paddingVertical: 18, paddingLeft: 18, paddingRight: 12 },
  icon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  body: { flex: 1, minWidth: 0, gap: 5 },
  title: { fontSize: 17, fontFamily: fonts.sansSemiBold },
  detail: { fontSize: 12 },
});
