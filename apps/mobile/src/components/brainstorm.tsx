import { useAction, useQuery } from "convex/react";
import { useState } from "react";
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api } from "@convex/_generated/api";
import { addTaskValues, entryValues, readLink, readTasks, removeTaskValues, type Task } from "@/lib/templates/brainstorming";
import { dueMark } from "@/lib/todo/due";
import { usePalette } from "~/lib/theme";
import { useWorkspace, type Note } from "~/lib/workspace";
import { failed } from "./item-list";

/**
 * A brainstorming note's tasks: write ideas down, tick them off, and send them
 * to the note's To-do list. Due dates, reminders and subtasks set on the web
 * show here; editing them stays on the web.
 */
export function Brainstorm({ note }: { note: Note }) {
  const palette = usePalette();
  const { writeNote } = useWorkspace();
  const connection = useQuery(api.global.queries.todoConnection);
  const send = useAction(api.note.actions.sendToTodo);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const tasks = readTasks(note.templateValues);
  const link = readLink(note.templateValues);
  const unsent = tasks.filter((task) => task.title && !task.transferred).length;

  const save = (templateValues: Record<string, string>) => void writeNote({ id: note.id, templateValues }).catch(failed);

  function add() {
    if (!draft.trim()) return;
    save(addTaskValues(tasks, { title: draft.trim() }));
    setDraft("");
  }

  async function sendAll() {
    setSending(true);
    try {
      const count = await send({ noteId: note.id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      Alert.alert("Sent to To-do", `${count === 1 ? "1 task is" : `${count} tasks are`} in ${link!.workspaceTitle} › ${link!.listTitle}.`);
    } catch (error) {
      failed(error);
    } finally {
      setSending(false);
    }
  }

  function remove(task: Task) {
    Alert.alert(`Delete “${task.title || "Untitled"}”?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => save(removeTaskValues(tasks, task)) },
    ]);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100}>
      <FlatList
        data={tasks}
        keyExtractor={(task) => task.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: 8 }}
        ListHeaderComponent={
          connection && link ? (
            <Pressable
              disabled={sending || !unsent}
              onPress={() => void sendAll()}
              style={[styles.send, { backgroundColor: palette.primary, opacity: sending || !unsent ? 0.5 : 1 }]}
            >
              <Text style={{ color: palette.onPrimary, fontWeight: "600", fontSize: 15 }}>
                {sending ? "Sending…" : unsent ? `Send ${unsent} to ${link.listTitle}` : "All sent to To-do"}
              </Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={<Text style={[styles.empty, { color: palette.muted }]}>Write an idea below to add your first task.</Text>}
        renderItem={({ item: task }) => {
          const due = dueMark(task.dueDate, task.dueTime);
          return (
            <Pressable onLongPress={() => remove(task)} style={styles.task}>
              <Pressable
                hitSlop={8}
                disabled={task.transferred}
                onPress={() => save(entryValues(task.id, { completed: !task.completed }))}
                style={[styles.check, { borderColor: task.completed ? palette.accent : palette.muted, backgroundColor: task.completed ? palette.accent : "transparent" }]}
              >
                {task.completed && <Text style={styles.tick}>✓</Text>}
              </Pressable>
              <View style={{ flex: 1 }}>
                <TextInput
                  defaultValue={task.title}
                  editable={!task.transferred}
                  multiline
                  placeholder="Untitled task"
                  placeholderTextColor={palette.muted}
                  onEndEditing={(event) => {
                    const title = event.nativeEvent.text.trim();
                    if (title !== task.title) save(entryValues(task.id, { title }));
                  }}
                  style={[styles.title, { color: palette.text }, task.completed && styles.done]}
                />
                <Text style={[styles.meta, { color: due.tone === "late" ? palette.accent : palette.muted }]}>
                  {[
                    task.dueDate ? due.long : null,
                    task.priority !== "none" ? `${task.priority} priority` : null,
                    task.subtasks.length ? `${task.subtasks.filter((s) => s.completed).length}/${task.subtasks.length} subtasks` : null,
                    task.transferred ? "In To-do" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
      <View style={[styles.composer, { borderColor: palette.border, backgroundColor: palette.background }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder="Add a task"
          placeholderTextColor={palette.muted}
          style={[styles.input, { color: palette.text, backgroundColor: palette.surface }]}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  send: { marginHorizontal: 20, marginVertical: 8, paddingVertical: 12, borderRadius: 12, alignItems: "center" },
  empty: { padding: 32, textAlign: "center", fontSize: 15 },
  task: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, marginTop: 3, alignItems: "center", justifyContent: "center" },
  tick: { color: "#fff", fontSize: 13, fontWeight: "700" },
  title: { fontSize: 17, padding: 0 },
  done: { textDecorationLine: "line-through", opacity: 0.55 },
  meta: { fontSize: 13, marginTop: 2 },
  composer: { padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
  input: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
