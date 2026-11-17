import { useConvex, useQuery } from "convex/react";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  ChevronLeft,
  ExternalLink,
  FileX,
  MoreHorizontal,
} from "lucide-react-native";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import {
  KeyboardAvoidingView,
  useKeyboardState,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { templateSummary } from "@/lib/templates";
import { Brainstorm } from "~/components/brainstorm";
import { EditorToolbar } from "~/components/editor-toolbar";
import NoteEditor, {
  type EditorRef,
  type SaveStatus,
} from "~/components/note-editor";
import type { Command } from "~/lib/editor-commands";
import { Button, Caption, EmptyState, Text } from "~/components/ui";
import { fromBase64, toBase64 } from "~/lib/bytes";
import { loadNoteDocument, saveNoteDocument } from "~/lib/note-documents";
import { env } from "~/lib/env";
import { fonts, useAppColorScheme, useTheme } from "~/lib/theme";
import { showDialog, showError, showToast } from "~/lib/ui-state";
import { isLive, useWorkspace, type Note } from "~/lib/workspace";

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, folders, notes } = useWorkspace();
  const note = notes[id];

  if (!note || note.deleted || !isLive(folders, note.folderId))
    return (
      <Frame>
        {!ready ? (
          <ActivityIndicator style={{ marginTop: 48 }} />
        ) : (
          <EmptyState
            icon={FileX}
            title="This note is gone"
            body="It may have been deleted on another device."
          />
        )}
      </Frame>
    );

  const template = templateSummary(note.templateKey);
  if (template?.kind === "tasks")
    return (
      <Frame note={note}>
        <Brainstorm note={note} />
      </Frame>
    );
  if (template)
    return (
      <Frame note={note}>
        <View style={{ padding: 20 }}>
          <EmptyState
            icon={ExternalLink}
            title={note.title || template.name}
            body={template.kind === "diagram" ? "Diagrams are drawn on the web and in the desktop app." : `${template.name} forms are filled in and downloaded as PDFs on the web.`}
            action={
              <Button
                label="Open on the web"
                icon={ExternalLink}
                onPress={() =>
                  void WebBrowser.openBrowserAsync(
                    `${env.webUrl}/notes/${note.id}`,
                  )
                }
              />
            }
          />
        </View>
      </Frame>
    );
  return <RichText note={note} />;
}

/**
 * The note page's own top bar: back, where the note lives, its save state and
 * its menu. With `onTitle`, the note's title is written here instead of the
 * sheet, so it names the note without becoming part of it.
 */
function Frame({
  note,
  status,
  onTitle,
  children,
}: {
  note?: Note;
  status?: ReactNode;
  onTitle?: (title: string) => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { folders, actions } = useWorkspace();
  const template = templateSummary(note?.templateKey);
  const menu = () =>
    note &&
    showDialog(note.title || "Untitled", undefined, [
      {
        text: "Open on the web",
        onPress: () =>
          void WebBrowser.openBrowserAsync(`${env.webUrl}/notes/${note.id}`),
      },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          showDialog(
            `Delete ${note.title || "this note"}?`,
            "This cannot be undone.",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                  router.back();
                  actions
                    .deleteNote(note.id)
                    .then(() => showToast("Note deleted"))
                    .catch(showError);
                },
              },
            ],
          ),
      },
      { text: "Cancel", style: "cancel" },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.card }}>
      <View
        style={[
          styles.bar,
          {
            paddingTop: insets.top + 12,
            borderBottomColor: theme.hairline,
            backgroundColor: theme.card,
          },
        ]}
      >
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={({ pressed }) => [
            styles.square,
            {
              borderColor: theme.controlBorder,
              backgroundColor: theme.card,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <ChevronLeft size={20} color={theme.foreground} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          {note && (
            <>
              <Caption
                numberOfLines={1}
                style={{
                  fontSize: 10,
                  letterSpacing: 2,
                  textTransform: "uppercase",
                  color: theme.accent,
                }}
              >
                {onTitle
                  ? (folders[note.folderId]?.name ?? "Note")
                  : (template?.name ?? "Note")}
              </Caption>
              {onTitle ? (
                <TextInput
                  // Keyed by the title so a rename from elsewhere shows up here.
                  key={note.title}
                  defaultValue={note.title}
                  placeholder="Untitled"
                  placeholderTextColor={theme.mutedForeground}
                  selectionColor={theme.accent}
                  maxLength={200}
                  returnKeyType="done"
                  accessibilityLabel="Note title"
                  onEndEditing={(event) =>
                    onTitle(event.nativeEvent.text.trim())
                  }
                  style={[styles.title, { color: theme.foreground }]}
                />
              ) : (
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: fonts.sansSemiBold, fontSize: 15 }}
                >
                  {folders[note.folderId]?.name ?? ""}
                </Text>
              )}
            </>
          )}
        </View>
        {status}
        {note && (
          <Pressable
            onPress={menu}
            accessibilityRole="button"
            accessibilityLabel="Note options"
            hitSlop={8}
            style={({ pressed }) => [
              styles.square,
              {
                borderColor: theme.controlBorder,
                backgroundColor: theme.card,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <MoreHorizontal size={20} color={theme.foreground} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function StatusPill({ status }: { status: SaveStatus }) {
  const theme = useTheme();
  const color =
    status === "error"
      ? theme.destructive
      : status === "saving" || status === "local"
        ? theme.ochre
        : theme.mutedForeground;
  return (
    <View style={[styles.pill, { backgroundColor: theme.muted }]}>
      <View
        style={[
          styles.pillDot,
          { backgroundColor: status === "saved" ? theme.green : color },
        ]}
      />
      <Caption style={{ fontFamily: fonts.sansSemiBold, color }}>
        {status === "saving"
          ? "Saving"
          : status === "error"
            ? "Not saved"
            : status === "local"
              ? "On this phone"
              : "Saved"}
      </Caption>
    </View>
  );
}

/** The rich-text body: the web editor in a web view, synced through Convex here. */
function RichText({ note }: { note: Note }) {
  const client = useConvex();
  const theme = useTheme();
  const dark = useAppColorScheme() === "dark";
  const { actions, online } = useWorkspace();
  const remoteId = note.remoteId as Id<"notes">;
  const [saved] = useState(() => loadNoteDocument(note.id));
  const persist = useCallback(
    (data: string) => saveNoteDocument(note.id, data),
    [note.id],
  );
  const head =
    useQuery(
      api.note.queries.contentHead,
      remoteId ? { noteId: remoteId } : "skip",
    ) ?? 0;
  const [seed] = useState(note.content);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const failing = useRef(false);
  const editor = useRef<EditorRef>(null);
  const [active, setActive] = useState<Command[]>([]);
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const onActive = useCallback(
    async (commands: Command[]) => setActive(commands),
    [],
  );

  const pull = useCallback(
    async (after: number) =>
      (
        await client.query(api.note.queries.contentChanges, {
          noteId: remoteId,
          after,
        })
      ).map((row) => ({ sequence: row.sequence, data: toBase64(row.data) })),
    [client, remoteId],
  );
  const push = useCallback(
    (changes: string[]) =>
      client.mutation(api.note.mutations.appendContentChanges, {
        noteId: remoteId,
        changes: changes.map(
          (change) => fromBase64(change).buffer as ArrayBuffer,
        ),
      }),
    [client, remoteId],
  );
  const project = useCallback(
    (sequence: number, html: string) =>
      client.mutation(api.note.mutations.projectContent, {
        noteId: remoteId,
        sequence,
        html,
      }),
    [client, remoteId],
  );
  const onStatus = useCallback(async (value: SaveStatus, message: string) => {
    setStatus(value);
    // Retries repeat the error; say it once.
    if (value === "error" && !failing.current)
      showToast(message || "Couldn’t save this note", "error");
    failing.current = value === "error";
  }, []);
  const onTitle = useCallback(
    (title: string) => {
      if (title !== note.title)
        actions.updateNote(note.id, { title }).catch(showError);
    },
    [note.id, note.title, actions],
  );

  return (
    <Frame
      note={note}
      status={<StatusPill status={status} />}
      onTitle={onTitle}
    >
      {
        // The page shrinks to the space above the keyboard, so the caret stays in view and the toolbar sits on the keyboard.
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <NoteEditor
            ref={editor}
            seed={seed}
            head={head}
            saved={saved}
            canSync={online && !!remoteId}
            persist={persist}
            colors={{ ...theme, dark }}
            pull={pull}
            push={push}
            project={project}
            onStatus={onStatus}
            onActive={onActive}
            dom={{
              style: { flex: 1, backgroundColor: theme.card },
              keyboardDisplayRequiresUserAction: false,
            }}
          />
          <EditorToolbar
            active={active}
            onRun={(command) => editor.current?.run(command)}
            bottom={keyboardOpen ? 8 : Math.max(insets.bottom, 12)}
          />
        </KeyboardAvoidingView>
      }
    </Frame>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  square: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  title: { fontFamily: fonts.sansSemiBold, fontSize: 15, padding: 0 },
});
