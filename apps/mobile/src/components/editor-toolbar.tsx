import * as Haptics from "expo-haptics";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { Command } from "~/lib/editor-commands";
import { useTheme } from "~/lib/theme";

const TOOLS: { command: Command; label: string; icon: LucideIcon }[] = [
  { command: "bold", label: "Bold", icon: Bold },
  { command: "italic", label: "Italic", icon: Italic },
  { command: "strike", label: "Strikethrough", icon: Strikethrough },
  { command: "heading2", label: "Heading", icon: Heading2 },
  { command: "heading3", label: "Subheading", icon: Heading3 },
  { command: "taskList", label: "Checklist", icon: ListTodo },
  { command: "bulletList", label: "Bulleted list", icon: List },
  { command: "orderedList", label: "Numbered list", icon: ListOrdered },
  { command: "blockquote", label: "Quote", icon: Quote },
  { command: "codeBlock", label: "Code", icon: Code },
  { command: "undo", label: "Undo", icon: Undo2 },
  { command: "redo", label: "Redo", icon: Redo2 },
];

/** The floating formatting dock under a note; it rides on top of the keyboard and scrolls sideways. */
export function EditorToolbar({ active, onRun, bottom }: { active: Command[]; onRun: (command: Command) => void; bottom: number }) {
  const theme = useTheme();
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: bottom, backgroundColor: theme.card }}>
      <View style={[styles.dock, { borderColor: theme.hairline, backgroundColor: theme.card }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.row} accessibilityRole="toolbar">
          {TOOLS.map(({ command, label, icon: Icon }) => {
            const on = active.includes(command);
            return (
              <Pressable
                key={command}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onRun(command);
                }}
                style={({ pressed }) => [styles.tool, { backgroundColor: on ? theme.primary : pressed ? theme.muted : "transparent" }]}
              >
                <Icon size={19} strokeWidth={on ? 2.4 : 1.9} color={on ? theme.primaryForeground : theme.mutedForeground} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: "#17120F",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  row: { gap: 2, padding: 6 },
  tool: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 12 },
});
