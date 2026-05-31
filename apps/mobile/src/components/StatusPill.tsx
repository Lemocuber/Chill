import { StyleSheet, Text, View } from "react-native";
import { colors, font } from "@/theme";

export function StatusPill({ label, tone = "idle" }: { label: string; tone?: "idle" | "live" | "warn" | "ok" }) {
  return (
    <View style={[styles.pill, styles[tone]]}>
      <View style={[styles.dot, styles[`${tone}Dot`]]} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignItems: "center", borderRadius: 999, flexDirection: "row", gap: 7, paddingHorizontal: 11, paddingVertical: 7 },
  label: { color: colors.ink, fontFamily: font, fontSize: 12, fontWeight: "800" },
  dot: { borderRadius: 99, height: 8, width: 8 },
  idle: { backgroundColor: colors.quiet },
  live: { backgroundColor: "#E0EACB" },
  warn: { backgroundColor: "#F2DDC3" },
  ok: { backgroundColor: "#DDE7EE" },
  idleDot: { backgroundColor: colors.muted },
  liveDot: { backgroundColor: colors.moss },
  warnDot: { backgroundColor: colors.clay },
  okDot: { backgroundColor: colors.blue }
});
