import { useConvex, useQuery } from "convex/react";
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from "react-native";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { getTemplate } from "@/lib/templates";
import { Brainstorm } from "~/components/brainstorm";
import { EmptyState, failed } from "~/components/item-list";
import NoteEditor, { type SaveStatus } from "~/components/note-editor";
import { fromBase64, toBase64 } from "~/lib/bytes";
import { env } from "~/lib/env";
import { usePalette } from "~/lib/theme";
import { isLive, useWorkspace, type Note } from "~/lib/workspace";

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const palette = usePalette();
  const { ready, folders, notes, writeNote } = useWorkspace();
  const note = notes[id];

  if (!note) return ready ? <EmptyState title="Note not found" body="It may have been deleted on another device." /> : <ActivityIndicator style={{ marginTop: 48 }} />;
  if (note.deleted || !isLive(folders, note.folderId)) return <EmptyState title="Note deleted" body="This note was deleted." />;

  const template = getTemplate(note.templateKey);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: template?.name ?? "" }} />
      <TextInput
        // Remount when the server renames the note elsewhere.
        key={note.title}
        defaultValue={note.title}
        placeholder="Untitled"
        placeholderTextColor={palette.muted}
        maxLength={200}
        multiline
        submitBehavior="blurAndSubmit"
        onEndEditing={(event) => {
          if (event.nativeEvent.text !== note.title) void writeNote({ id: note.id, title: event.nativeEvent.text }).catch(failed);
        }}
        style={[styles.title, { color: palette.text }]}
      />
      {template?.kind === "tasks" ? (
        <Brainstorm note={note} />
      ) : template ? (
        <View style={styles.form}>
          <Text style={[styles.formText, { color: palette.muted }]}>{template.name} forms are filled in and downloaded as PDFs on the web.</Text>
          <Pressable onPress={() => void WebBrowser.openBrowserAsync(`${env.webUrl}/notes/${note.id}`)} style={[styles.formButton, { backgroundColor: palette.primary }]}>
            <Text style={{ color: palette.onPrimary, fontWeight: "600", fontSize: 16 }}>Open on the web</Text>
          </Pressable>
        </View>
      ) : note.remoteId ? (
        <Body note={note} remoteId={note.remoteId as Id<"notes">} />
      ) : (
        <ActivityIndicator style={{ marginTop: 48 }} />
      )}
    </View>
  );
}

/** The rich-text body: the web editor in a web view, synced through Convex here. */
function Body({ note, remoteId }: { note: Note; remoteId: Id<"notes"> }) {
  const client = useConvex();
  const dark = useColorScheme() === "dark";
  const palette = usePalette();
  const head = useQuery(api.note.queries.contentHead, { noteId: remoteId }) ?? 0;
  const [seed] = useState(note.content);
  const [status, setStatus] = useState<{ value: SaveStatus; message: string }>({ value: "saved", message: "" });

  const pull = useCallback(
    async (after: number) =>
      (await client.query(api.note.queries.contentChanges, { noteId: remoteId, after })).map((row) => ({ sequence: row.sequence, data: toBase64(row.data) })),
    [client, remoteId],
  );
  const push = useCallback(
    (changes: string[]) =>
      client.mutation(api.note.mutations.appendContentChanges, { noteId: remoteId, changes: changes.map((change) => fromBase64(change).buffer as ArrayBuffer) }),
    [client, remoteId],
  );
  const project = useCallback(
    (sequence: number, html: string) => client.mutation(api.note.mutations.projectContent, { noteId: remoteId, sequence, html }),
    [client, remoteId],
  );
  const onStatus = useCallback(async (value: SaveStatus, message: string) => setStatus({ value, message }), []);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Text style={{ color: status.value === "error" ? palette.accent : palette.muted, fontSize: 14 }}>
              {status.value === "saving" ? "Saving…" : status.value === "error" ? "Not saved" : "Saved"}
            </Text>
          ),
        }}
      />
      {status.value === "error" && <Text style={[styles.error, { color: palette.accent }]}>{status.message}</Text>}
      <NoteEditor seed={seed} head={head} dark={dark} pull={pull} push={push} project={project} onStatus={onStatus} dom={{ style: { flex: 1 }, keyboardDisplayRequiresUserAction: false }} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: "700", fontFamily: "serif", paddingHorizontal: 18, paddingTop: 8, paddingBottom: 4 },
  form: { padding: 24, gap: 16, alignItems: "flex-start" },
  formText: { fontSize: 16, lineHeight: 22 },
  formButton: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12 },
  error: { paddingHorizontal: 18, fontSize: 13 },
});
