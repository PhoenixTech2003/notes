import { Image } from "expo-image";
import { useState } from "react";
import icon from "../../assets/images/icon.png";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSession } from "~/lib/session";
import { usePalette } from "~/lib/theme";

export default function SignIn() {
  const palette = usePalette();
  const { signIn } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    setError(await signIn().catch((cause: unknown) => (cause instanceof Error ? cause.message : String(cause))));
    setPending(false);
  }

  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <Image source={icon} style={styles.icon} alt="" />
      <Text style={[styles.title, { color: palette.text }]}>Notes</Text>
      <Text style={[styles.body, { color: palette.muted }]}>
        Sign in with Google in the browser, then connect this phone to your notes.
      </Text>
      <Pressable
        disabled={pending}
        onPress={() => void start()}
        style={[styles.button, { backgroundColor: palette.primary, opacity: pending ? 0.6 : 1 }]}
      >
        {pending ? <ActivityIndicator color={palette.onPrimary} /> : <Text style={[styles.label, { color: palette.onPrimary }]}>Sign in</Text>}
      </Pressable>
      {error && <Text style={[styles.body, { color: palette.accent }]}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 },
  icon: { width: 88, height: 88, borderRadius: 20 },
  title: { fontSize: 34, fontWeight: "700", fontFamily: "serif" },
  body: { fontSize: 16, textAlign: "center", lineHeight: 22, maxWidth: 320 },
  button: { marginTop: 8, height: 50, minWidth: 220, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 17, fontWeight: "600" },
});
