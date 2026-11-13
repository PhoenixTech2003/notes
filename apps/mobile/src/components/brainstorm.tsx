import { useAction, useQuery } from "convex/react";
import { router } from "expo-router";
import { ArrowUp, Send } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from "react-native";
import { KeyboardAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@convex/_generated/api";
import { addTaskValues, entryValues, newId, readLink, readTasks, removeTaskValues, type Task } from "@/lib/templates/brainstorming";
import { dueMark } from "@/lib/todo/due";
import { Button, Caption, Checkbox, Docket, DocketHeader, Text } from "./ui";
import { fonts, useTheme } from "~/lib/theme";
import { showDialog, showError, showToast } from "~/lib/ui-state";
import { useWorkspace, type Note } from "~/lib/workspace";

/**
 * A brainstorming note's tasks: write ideas down, tick them off, and send them
 * to the note's To-do list. Due dates, reminders and subtasks set on the web
 * show here; tapping a task opens it to edit.
 */
export function Brainstorm({ note }: { note: Note }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { actions } = useWorkspace();
  const connection = useQuery(api.global.queries.todoConnection);
  const send = useAction(api.note.actions.sendToTodo);
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  // Brings a task just added into view once it lays out at the end of "To do".
  const scroll = useRef<ScrollViewInstance>(null);
  const viewportHeight = useRef(0);
  const openTop = useRef(0);
  const added = useRef<string | null>(null);
  const tasks = readTasks(note.templateValues);
  const link = readLink(note.templateValues);
  const open = tasks.filter((task) => !task.completed);
  const done = tasks.filter((task) => task.completed);
  const unsent = tasks.filter((task) => task.title && !task.transferred).length;

  const save = (templateValues: Record<string, string>) => void actions.updateNoteTemplateValues(note.id, templateValues).catch(showError);

  function add() {
    if (!draft.trim()) return;
    const id = newId("t");
    added.current = id;
    save(addTaskValues(tasks, { title: draft.trim() }, id));
    setDraft("");
  }

  async function sendAll() {
    setSending(true);
    try {
      const count = await send({ noteId: note.id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      showToast(count === 1 ? `Sent 1 task to ${link!.listTitle}` : `Sent ${count} tasks to ${link!.listTitle}`);
    } catch (error) {
      showError(error);
    } finally {
      setSending(false);
    }
  }

  const row = (task: Task) => {
    const due = dueMark(task.dueDate, task.dueTime);
    const meta = [
      task.dueDate ? due.long : null,
      task.priority !== "none" ? `${task.priority[0].toUpperCase()}${task.priority.slice(1)} priority` : null,
      task.subtasks.length ? `${task.subtasks.filter((subtask) => subtask.completed).length}/${task.subtasks.length} subtasks` : null,
      task.transferred ? "In To-do" : null,
    ].filter(Boolean);
    return (
      <Animated.View
        key={task.id}
        onLayout={(event) => {
          if (added.current !== task.id) return;
          added.current = null;
          const { y, height } = event.nativeEvent.layout;
          // The content's 20 bottom padding keeps the row clear of the composer.
          scroll.current?.scrollTo({ y: Math.max(0, openTop.current + y + height + 20 - viewportHeight.current) });
        }}
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(120)}
        layout={LinearTransition.duration(220)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Opens the task to edit it"
          onPress={() => router.push({ pathname: "/task", params: { noteId: note.id, taskId: task.id } })}
          // A sent task belongs to To-do now, so it can't be deleted here.
          onLongPress={
            task.transferred
              ? undefined
              : () =>
                  showDialog(`Delete ${task.title || "this task"}?`, undefined, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete", style: "destructive", onPress: () => save(removeTaskValues(tasks, task)) },
                  ])
          }
          style={({ pressed }) => [styles.task, { borderTopColor: theme.hairline, backgroundColor: pressed ? theme.muted : "transparent" }]}
        >
          <View style={{ paddingTop: 2 }}>
            <Checkbox
              checked={task.completed}
              disabled={task.transferred}
              label={task.title || "Task"}
              onChange={(completed) => save(entryValues(task.id, { completed }))}
            />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: task.title ? (task.completed ? theme.mutedForeground : theme.foreground) : theme.mutedForeground }, task.completed && styles.done]}>
              {task.title || "Untitled task"}
            </Text>
            {meta.length > 0 && (
              <Caption style={{ fontSize: 12, color: due.tone === "late" && !task.completed ? theme.destructive : theme.mutedForeground }}>{meta.join(" · ")}</Caption>
            )}
          </View>
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior="padding">
      <ScrollView
        ref={scroll}
        onLayout={(event) => (viewportHeight.current = event.nativeEvent.layout.height)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 20, gap: 20 }}
      >
        <TextInput
          key={note.title}
          defaultValue={note.title}
          placeholder="Untitled"
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.accent}
          maxLength={200}
          multiline
          submitBehavior="blurAndSubmit"
          onEndEditing={(event) => {
            const title = event.nativeEvent.text.trim();
            if (title !== note.title) actions.updateNote(note.id, { title }).catch(showError);
          }}
          style={[styles.noteTitle, { color: theme.foreground }]}
        />
        {connection && link ? (
          <Button
            label={sending ? "Sending…" : unsent ? `Send ${unsent} to ${link.listTitle}` : `All sent to ${link.listTitle}`}
            icon={Send}
            disabled={sending || !unsent}
            onPress={() => void sendAll()}
          />
        ) : null}
        <View onLayout={(event) => (openTop.current = event.nativeEvent.layout.y)}>
          <Docket>
            <DocketHeader label="To do" count={open.length} />
            {open.length ? (
              open.map(row)
            ) : (
              <Text style={{ paddingHorizontal: 20, paddingBottom: 24, paddingTop: 4, fontSize: 14, color: theme.mutedForeground }}>
                {tasks.length ? "Everything’s ticked off." : "Write an idea below to add your first task."}
              </Text>
            )}
          </Docket>
        </View>
        {done.length > 0 && (
          <Docket>
            <DocketHeader label="Done" count={done.length} />
            {done.map(row)}
          </Docket>
        )}
      </ScrollView>
      <View style={[styles.composer, { paddingBottom: keyboardOpen ? 12 : Math.max(insets.bottom, 12), borderTopColor: theme.hairline, backgroundColor: theme.background }]}>
        <View style={[styles.composerField, { borderColor: theme.controlBorder, backgroundColor: theme.card }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder="Add a task"
            placeholderTextColor={theme.mutedForeground}
            selectionColor={theme.accent}
            style={[styles.composerInput, { color: theme.foreground }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add task"
            disabled={!draft.trim()}
            onPress={add}
            style={({ pressed }) => [styles.composerButton, { backgroundColor: theme.primary, opacity: !draft.trim() ? 0.35 : pressed ? 0.8 : 1 }]}
          >
            <ArrowUp size={18} color={theme.primaryForeground} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  noteTitle: { fontFamily: fonts.serifSemiBold, fontSize: 30, lineHeight: 38, letterSpacing: -0.6, padding: 0 },
  task: { flexDirection: "row", gap: 14, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
  title: { fontFamily: fonts.sansMedium, fontSize: 16, lineHeight: 22, padding: 0 },
  done: { textDecorationLine: "line-through" },
  composer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  composerField: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, paddingRight: 6, minHeight: 56 },
  // Fills the whole field so a tap anywhere left of the button focuses it.
  composerInput: { flex: 1, alignSelf: "stretch", paddingLeft: 16, fontFamily: fonts.sans, fontSize: 16, paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center" },
  composerButton: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
