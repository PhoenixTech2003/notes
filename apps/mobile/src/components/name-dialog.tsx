import { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { usePalette } from "~/lib/theme";

/** Asks for a name; Alert.prompt is iOS-only. */
export function NameDialog({
  open,
  title,
  initial = "",
  action,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial?: string;
  action: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Mounted per opening, so it starts from `initial` each time. */}
      {open && (
        <Form
          title={title}
          initial={initial}
          action={action}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </Modal>
  );
}

function Form({
  title,
  initial,
  action,
  onClose,
  onSubmit,
}: {
  title: string;
  initial: string;
  action: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const palette = usePalette();
  const [value, setValue] = useState(initial);
  const submit = () => {
    if (!value.trim()) return;
    onSubmit(value.trim());
    onClose();
  };

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={[styles.card, { backgroundColor: palette.surface }]}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        <TextInput
          autoFocus
          value={value}
          onChangeText={setValue}
          onSubmitEditing={submit}
          maxLength={200}
          placeholder="Name"
          placeholderTextColor={palette.muted}
          style={[
            styles.input,
            { color: palette.text, borderColor: palette.border },
          ]}
        />
        <View style={styles.actions}>
          <Pressable onPress={onClose} style={styles.button}>
            <Text style={{ color: palette.muted, fontSize: 16 }}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            style={[styles.button, { backgroundColor: palette.primary }]}
          >
            <Text
              style={{
                color: palette.onPrimary,
                fontSize: 16,
                fontWeight: "600",
              }}
            >
              {action}
            </Text>
          </Pressable>
        </View>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 24,
  },
  card: { borderRadius: 16, padding: 20, gap: 16 },
  title: { fontSize: 18, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});
