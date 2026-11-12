import { router, useLocalSearchParams } from "expo-router";
import { Plus, Trash2, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import {
  addSubtaskValues,
  entryValues,
  followDue,
  PRIORITIES,
  readTasks,
  removeSubtaskValues,
  removeTaskValues,
  sortSubtasks,
  type Priority,
  type SubtaskChanges,
  type Task,
  type TaskChanges,
} from "@/lib/templates/brainstorming";
import { DueFields } from "~/components/date-picker";
import { Button, Caption, Checkbox, Field, Segmented, SheetBody, SheetTitle } from "~/components/ui";
import { useDueAgenda, type Agenda } from "~/lib/due-agenda";
import { fonts, useTheme } from "~/lib/theme";
import { showDialog, showError } from "~/lib/ui-state";
import { useWorkspace } from "~/lib/workspace";

const PRIORITY_LABEL: Record<Priority, string> = { none: "None", low: "Low", medium: "Medium", high: "High" };

/** Edit a brainstorming task: what it is, when it's due, how much it matters, and its steps. */
export default function TaskSheet() {
  const { noteId, taskId } = useLocalSearchParams<{ noteId: string; taskId: string }>();
  const { notes, actions } = useWorkspace();
  const values = notes[noteId]?.templateValues;
  const tasks = values ? readTasks(values) : [];
  const task = tasks.find((candidate) => candidate.id === taskId);

  // Leave once the task is gone, e.g. deleted on another device.
  const agenda = useDueAgenda(noteId, taskId);
  const gone = !task;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);
  if (!task) return null;

  const save = (changes: Record<string, string>) => void actions.updateNoteTemplateValues(noteId, changes).catch(showError);
  return <TaskForm task={task} tasks={tasks} agenda={agenda} save={save} />;
}

function TaskForm({ task, tasks, agenda, save }: { task: Task; tasks: Task[]; agenda: Agenda; save: (changes: Record<string, string>) => void }) {
  const theme = useTheme();
  const locked = task.transferred;
  const ink: Record<Priority, string> = { none: theme.hairline, low: theme.ring, medium: theme.ochre, high: theme.accent };
  const pickPriority = (id: string, title: string) =>
    showDialog(`Priority for ${title || "this subtask"}`, undefined, [
      ...PRIORITIES.map((priority) => ({ text: PRIORITY_LABEL[priority], onPress: () => updateSubtask(id, { priority }) })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  const update = (changes: TaskChanges) => save(entryValues(task.id, followDue(task, changes)));
  const updateSubtask = (id: string, changes: SubtaskChanges) => save(entryValues(id, changes));

  // Typed text is saved when a field is left, and when the sheet closes mid-edit.
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const deleted = useRef(false);
  const commit = () => {
    if (deleted.current) return;
    const changes: TaskChanges = {};
    if (title.trim() !== task.title) changes.title = title.trim();
    if (description !== task.description) changes.description = description;
    if (Object.keys(changes).length) save(entryValues(task.id, changes));
  };
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => () => latest.current(), []);

  const [step, setStep] = useState("");
  const addStep = () => {
    if (!step.trim()) return;
    save(addSubtaskValues(task, { title: step.trim() }));
    setStep("");
  };

  const remove = () =>
    showDialog(`Delete ${task.title || "this task"}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        // The sheet closes itself once the task is gone.
        onPress: () => {
          deleted.current = true;
          save(removeTaskValues(tasks, task));
        },
      },
    ]);

  return (
    <SheetBody>
      <SheetTitle eyebrow="Task" title={task.title || "Untitled task"} subtitle={locked ? "Sent to To-do. Edit it there; ticking it off still shows here." : undefined} />
      <Field label="Task" value={title} onChangeText={setTitle} onEndEditing={commit} placeholder="What needs doing?" editable={!locked} multiline maxLength={500} />
      <Field label="Notes" value={description} onChangeText={setDescription} onEndEditing={commit} placeholder="Details, links, context…" editable={!locked} multiline />

      <View style={{ gap: 10, opacity: locked ? 0.5 : 1 }}>
        <Label text="Due" />
        <DueFields disabled={locked} agenda={agenda} value={{ date: task.dueDate, time: task.dueTime }} onChange={(due) => update({ dueDate: due.date, dueTime: due.date ? due.time : "" })} />
      </View>

      <View style={{ gap: 10, opacity: locked ? 0.5 : 1 }} pointerEvents={locked ? "none" : "auto"}>
        <Label text="Priority" />
        <Segmented value={task.priority} onChange={(priority) => update({ priority })} options={PRIORITIES.map((value) => ({ value, label: PRIORITY_LABEL[value] }))} />
      </View>

      <View style={{ gap: 10 }}>
        <Label text={task.subtasks.length ? `Subtasks · ${task.subtasks.filter((subtask) => subtask.completed).length}/${task.subtasks.length}` : "Subtasks"} />
        <View style={[styles.steps, { borderColor: theme.controlBorder, backgroundColor: theme.card }]}>
          {sortSubtasks(task.subtasks).map((subtask, index) => (
            <View key={subtask.id} style={[styles.step, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline }]}>
              {/* Its priority: the stroke a task carries, tapped to change. */}
              <Pressable
                hitSlop={10}
                disabled={locked}
                accessibilityRole="button"
                accessibilityLabel={`Priority: ${PRIORITY_LABEL[subtask.priority]}`}
                onPress={() => pickPriority(subtask.id, subtask.title)}
              >
                <View style={{ width: 4, height: 22, borderRadius: 2, backgroundColor: ink[subtask.priority], opacity: subtask.completed ? 0.35 : 1 }} />
              </Pressable>
              <Checkbox size={20} checked={subtask.completed} disabled={locked} label={subtask.title || "Subtask"} onChange={(completed) => updateSubtask(subtask.id, { completed })} />
              <TextInput
                defaultValue={subtask.title}
                editable={!locked}
                multiline
                placeholder="Untitled subtask"
                placeholderTextColor={theme.mutedForeground}
                selectionColor={theme.accent}
                onEndEditing={(event) => {
                  const next = event.nativeEvent.text.trim();
                  if (next !== subtask.title) updateSubtask(subtask.id, { title: next });
                }}
                style={[styles.stepInput, { color: subtask.completed ? theme.mutedForeground : theme.foreground }, subtask.completed && { textDecorationLine: "line-through" }]}
              />
              {!locked && (
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${subtask.title || "subtask"}`} onPress={() => save(removeSubtaskValues(task, subtask))}>
                  <X size={16} color={theme.mutedForeground} />
                </Pressable>
              )}
            </View>
          ))}
          {!locked && (
            <View style={[styles.step, task.subtasks.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline }]}>
              <Plus size={18} color={theme.mutedForeground} />
              <TextInput
                value={step}
                onChangeText={setStep}
                onSubmitEditing={addStep}
                submitBehavior="submit"
                returnKeyType="done"
                placeholder="Add a subtask"
                placeholderTextColor={theme.mutedForeground}
                selectionColor={theme.accent}
                style={[styles.stepInput, { color: theme.foreground }]}
              />
              {step.trim() ? <Button label="Add" size="sm" variant="ghost" onPress={addStep} /> : null}
            </View>
          )}
        </View>
      </View>

      {task.reminders.length > 0 || task.recurrence ? (
        <Caption style={{ fontSize: 13, lineHeight: 18 }}>Reminders and repeats are set on the web; moving the due date moves its reminders with it.</Caption>
      ) : null}

      {/* A sent task belongs to To-do now, so it can't be deleted here. */}
      {!locked && <Button label="Delete task" icon={Trash2} variant="outline" onPress={remove} />}
    </SheetBody>
  );
}

function Label({ text }: { text: string }) {
  return <Caption style={{ textTransform: "uppercase", letterSpacing: 2 }}>{text}</Caption>;
}

const styles = StyleSheet.create({
  steps: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  step: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, paddingVertical: 8 },
  stepInput: { flex: 1, fontFamily: fonts.sans, fontSize: 15, lineHeight: 20, paddingVertical: 4, includeFontPadding: false },
});
