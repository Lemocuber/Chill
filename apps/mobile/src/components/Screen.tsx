import type { PropsWithChildren } from "react";
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, font } from "@/theme";

export function Screen({ children, contentStyle, scroll = true }: PropsWithChildren<{ contentStyle?: StyleProp<ViewStyle>; scroll?: boolean }>) {
  if (!scroll) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={[styles.content, styles.fixedContent, contentStyle]}>{children}</View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, contentStyle]} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.titleBlock}>
      <Text style={styles.kicker}>Chill</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { gap: 18, padding: 18, paddingBottom: 36 },
  fixedContent: { flex: 1, minHeight: 0 },
  titleBlock: { gap: 6 },
  kicker: { color: colors.moss, fontFamily: font, fontSize: 13, fontWeight: "800", letterSpacing: 0 },
  title: { color: colors.ink, fontFamily: font, fontSize: 30, fontWeight: "800", letterSpacing: 0 },
  subtitle: { color: colors.muted, fontFamily: font, fontSize: 15, lineHeight: 22 }
});
