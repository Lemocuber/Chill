import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { Card } from "@/components/Card";
import { PageTitle, Screen } from "@/components/Screen";
import { demoHistory } from "@/data/demoHistory";
import { colors, font } from "@/theme";

export default function HistoryScreen() {
  const avg = Math.round((demoHistory.reduce((sum, item) => sum + item.rating, 0) / demoHistory.length) * 10) / 10;
  return (
    <Screen>
      <PageTitle title="日历回顾" subtitle="用本地演示数据展示每天的平稳度、会话数和提醒次数。" />
      <Card tone="quiet">
        <View style={styles.summaryRow}>
          <View>
            <Text style={styles.score}>{avg}</Text>
            <Text style={styles.meta}>近四天平均</Text>
          </View>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryTitle}>今天保持轻量记录</Text>
            <Text style={styles.summaryText}>正式录音存储会在 Android 外部文件目录接入后补齐。</Text>
          </View>
        </View>
      </Card>
      <View style={styles.list}>
        {demoHistory.map(day => (
          <Card key={day.date}>
            <View style={styles.dayHeader}>
              <View>
                <Text style={styles.day}>{day.label}</Text>
                <Text style={styles.date}>{day.date}</Text>
              </View>
              <View style={styles.rating}>
                {Array.from({ length: 5 }).map((_, index) => (
                  <Ionicons key={index} color={index < day.rating ? colors.amber : colors.line} name="leaf" size={18} />
                ))}
              </View>
            </View>
            <View style={styles.metrics}>
              <Text style={styles.metric}>{day.sessions} 次会话</Text>
              <Text style={styles.metric}>{day.nudges} 次提醒</Text>
            </View>
            <Text style={styles.note}>{day.note}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryRow: { alignItems: "center", flexDirection: "row", gap: 18 },
  score: { color: colors.moss, fontFamily: font, fontSize: 52, fontWeight: "800", letterSpacing: 0 },
  meta: { color: colors.muted, fontFamily: font, fontSize: 12, fontWeight: "800" },
  summaryCopy: { flex: 1, gap: 5 },
  summaryTitle: { color: colors.ink, fontFamily: font, fontSize: 17, fontWeight: "800" },
  summaryText: { color: colors.muted, fontFamily: font, fontSize: 14, lineHeight: 20 },
  list: { gap: 12 },
  dayHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  day: { color: colors.ink, fontFamily: font, fontSize: 20, fontWeight: "800" },
  date: { color: colors.muted, fontFamily: font, fontSize: 13, marginTop: 2 },
  rating: { flexDirection: "row", gap: 3 },
  metrics: { flexDirection: "row", gap: 10, marginTop: 14 },
  metric: { backgroundColor: colors.quiet, borderRadius: 999, color: colors.ink, fontFamily: font, fontSize: 12, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 6 },
  note: { color: colors.muted, fontFamily: font, fontSize: 14, lineHeight: 21, marginTop: 12 }
});
