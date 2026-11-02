import * as Updates from "expo-updates";
import { Sparkles } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AppState, Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PILL_CLEARANCE } from "./screen";
import { Button, Text } from "./ui";
import { closeDialog, useUi } from "~/lib/ui-state";
import { fonts, useTheme } from "~/lib/theme";

/** Floating layers above every screen: the update card, toasts and dialogs. */
export function Overlays() {
  return (
    <>
      <UpdateBanner />
      <Toast />
      <DialogHost />
    </>
  );
}

/** The app's own alert: a card in the middle of the screen. */
function DialogHost() {
  const theme = useTheme();
  const { dialog } = useUi();
  const cancel = dialog?.buttons.find((button) => button.style === "cancel");
  // Two buttons sit side by side; more stack, cancel last.
  const stacked = (dialog?.buttons.length ?? 0) > 2;
  const buttons = stacked
    ? [...(dialog?.buttons ?? [])].sort((a, b) => Number(a.style === "cancel") - Number(b.style === "cancel"))
    : (dialog?.buttons ?? []);
  const dismiss = () => {
    closeDialog();
    cancel?.onPress?.();
  };
  return (
    <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={dismiss}>
      <Pressable accessibilityLabel="Close" onPress={dismiss} style={styles.backdrop}>
        {dialog && (
          <Pressable key={dialog.id} onPress={() => undefined} accessibilityRole="alert" style={[styles.card, { borderColor: theme.hairline, backgroundColor: theme.card }]}>
            <Text style={{ fontSize: 18, lineHeight: 24, fontFamily: fonts.sansSemiBold }}>{dialog.title}</Text>
            {dialog.message ? <Text style={{ fontSize: 14, lineHeight: 20, color: theme.mutedForeground }}>{dialog.message}</Text> : null}
            <View style={[styles.buttons, stacked ? { flexDirection: "column" } : { flexDirection: "row", justifyContent: "flex-end" }]}>
              {buttons.map((button) => (
                <Button
                  key={button.text}
                  label={button.text}
                  size="sm"
                  variant={button.style === "destructive" ? "destructive" : button.style === "cancel" ? "ghost" : stacked ? "outline" : "primary"}
                  onPress={() => {
                    closeDialog();
                    button.onPress?.();
                  }}
                />
              ))}
            </View>
          </Pressable>
        )}
      </Pressable>
    </Modal>
  );
}

/** Transient confirmations, floating just above the tab dock. */
function Toast() {
  const theme = useTheme();
  const { toast } = useUi();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const error = toast.tone === "error";
  return (
    <Animated.View
      key={toast.id}
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="none"
      style={[styles.toastWrap, { bottom: insets.bottom + PILL_CLEARANCE - 32 }]}
    >
      <Text
        style={[
          styles.toast,
          { backgroundColor: error ? theme.destructive : theme.foreground, color: error ? theme.destructiveForeground : theme.background },
        ]}
      >
        {toast.message}
      </Text>
    </Animated.View>
  );
}

/**
 * Updates download quietly at launch and when the app comes back to the
 * foreground. Once one is ready, this card offers to restart into it now;
 * otherwise it applies on the next launch anyway.
 */
function UpdateBanner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  const [deferred, setDeferred] = useState<string | null>(null);

  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;
    const check = () =>
      void Updates.checkForUpdateAsync()
        .then((result) => (result.isAvailable ? Updates.fetchUpdateAsync() : null))
        .catch(() => {});
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => foreground.remove();
  }, []);

  const id = downloadedUpdate?.updateId ?? "pending";
  if (!isUpdatePending || deferred === id) return null;
  return (
    <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(160)} style={[styles.update, { bottom: insets.bottom + PILL_CLEARANCE }]}>
      <View style={[styles.updateCard, { borderColor: theme.hairline, backgroundColor: theme.card }]}>
        <Sparkles size={18} color={theme.accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.sansSemiBold, fontSize: 14 }}>A new version is ready</Text>
          <Text style={{ fontSize: 12, color: theme.mutedForeground }}>Restart to use it now, or it applies next launch.</Text>
        </View>
        <Button label="Later" variant="ghost" size="sm" onPress={() => setDeferred(id)} />
        <Button label="Restart" size="sm" onPress={() => void Updates.reloadAsync()} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", paddingHorizontal: 24 },
  card: { width: "100%", maxWidth: 380, gap: 8, borderRadius: 28, borderWidth: 1, padding: 24 },
  buttons: { marginTop: 16, gap: 8 },
  toastWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  toast: { overflow: "hidden", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, fontSize: 13, fontFamily: fonts.sansSemiBold },
  update: { position: "absolute", left: 16, right: 16 },
  updateCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 24,
    borderWidth: 1,
    padding: 12,
    paddingLeft: 16,
    shadowColor: "#17120F",
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
