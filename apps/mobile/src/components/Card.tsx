import type { PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";
import { colors, shadow } from "@/theme";

export function Card({ children, tone = "surface" }: PropsWithChildren<{ tone?: "surface" | "quiet" | "leaf" }>) {
  return <View style={[styles.card, styles[tone]]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderColor: colors.line, borderRadius: 8, borderWidth: 1, padding: 16, ...shadow },
  surface: { backgroundColor: colors.surface },
  quiet: { backgroundColor: colors.quiet },
  leaf: { backgroundColor: colors.leaf }
});
