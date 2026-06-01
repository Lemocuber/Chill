import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { DailySummary } from "@chill/shared";
import { PageTitle, Screen } from "@/components/Screen";
import { demoHistory } from "@/data/demoHistory";
import { colors, font } from "@/theme";

type CalendarCell = {
  date: Date;
  iso: string;
  inMonth: boolean;
  summary?: DailySummary;
};

const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
const monthTitle = new Intl.DateTimeFormat("zh-CN", { month: "long", year: "numeric" });

const isoDate = (date: Date) => {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const mondayOffset = (date: Date) => (date.getDay() + 6) % 7;

const generatedSummary = (date: Date): DailySummary | undefined => {
  const today = new Date();
  if (date > new Date(today.getFullYear(), today.getMonth(), today.getDate())) return undefined;
  const day = date.getDate();
  const rating = Math.max(2, Math.min(5, 5 - ((day + date.getMonth()) % 4 === 0 ? 2 : (day + 1) % 3 === 0 ? 1 : 0)));
  const nudges = rating <= 3 ? 2 : rating === 4 && day % 2 === 0 ? 1 : 0;
  return {
    date: isoDate(date),
    label: day === today.getDate() && date.getMonth() === today.getMonth() ? "今天" : `${date.getMonth() + 1}月${day}日`,
    rating,
    sessions: 1 + (day % 3),
    nudges,
    note: nudges ? "有提醒介入，对话随后回到较轻的节奏。" : "整体节奏平稳，没有明显升级。"
  };
};

export default function HistoryScreen() {
  const today = useMemo(() => new Date(), []);
  const { width } = useWindowDimensions();
  const todayIso = isoDate(today);
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [detailOpen, setDetailOpen] = useState(false);
  const monthStart = useMemo(() => new Date(today.getFullYear(), today.getMonth(), 1), [today]);
  const desktop = width >= 820;

  const summaries = useMemo(() => {
    const map = new Map(demoHistory.map(item => [item.date, item]));
    Array.from({ length: today.getDate() }).forEach((_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), index + 1);
      const iso = isoDate(date);
      if (!map.has(iso)) {
        const summary = generatedSummary(date);
        if (summary) map.set(iso, summary);
      }
    });
    return map;
  }, [today]);

  const cells = useMemo<CalendarCell[]>(() => {
    const first = addDays(monthStart, -mondayOffset(monthStart));
    return Array.from({ length: 42 }, (_, index) => {
      const date = addDays(first, index);
      const iso = isoDate(date);
      return { date, iso, inMonth: date.getMonth() === monthStart.getMonth(), summary: summaries.get(iso) };
    });
  }, [monthStart, summaries]);

  const selected = summaries.get(selectedIso) || generatedSummary(new Date(`${selectedIso}T00:00:00`));
  const monthSummaries = Array.from(summaries.values()).filter(item => item.date.startsWith(`${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, "0")}`));
  const avg = monthSummaries.length ? Math.round((monthSummaries.reduce((sum, item) => sum + item.rating, 0) / monthSummaries.length) * 10) / 10 : 0;

  return (
    <Screen scroll={false} contentStyle={[styles.screenContent, desktop && styles.screenContentDesktop]}>
      <PageTitle title="日历回顾" subtitle="按月查看每天的平稳度、提醒和会话数量。" />

      <View style={styles.monthPanel}>
        <View style={styles.monthHeader}>
          <View>
            <Text style={styles.monthTitle}>{monthTitle.format(monthStart)}</Text>
            <Text style={styles.monthMeta}>本月平均 {avg || "-"} · {monthSummaries.reduce((sum, item) => sum + item.nudges, 0)} 次提醒</Text>
          </View>
          <View style={styles.todayBadge}>
            <Text style={styles.todayBadgeText}>今天 {today.getDate()}</Text>
          </View>
        </View>

        <View style={styles.weekRow}>
          {weekdays.map(day => (
            <Text key={day} style={styles.weekday}>{day}</Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map(cell => {
            const isSelected = cell.iso === selectedIso;
            const isToday = cell.iso === todayIso;
            return (
              <Pressable
                key={cell.iso}
                onPress={() => {
                  setSelectedIso(cell.iso);
                  setDetailOpen(true);
                }}
                style={({ pressed }) => [
                  styles.dayCell,
                  !cell.inMonth && styles.outsideCell,
                  isSelected && styles.selectedCell,
                  isToday && styles.todayCell,
                  pressed && styles.pressed
                ]}
              >
                <Text style={[styles.dayNumber, !cell.inMonth && styles.outsideText, isSelected && styles.selectedText]}>{cell.date.getDate()}</Text>
                {cell.summary ? (
                  <View style={styles.markerRow}>
                    {Array.from({ length: 5 }).map((_, index) => (
                      <View key={index} style={[styles.marker, index < cell.summary!.rating ? styles.markerOn : styles.markerOff]} />
                    ))}
                  </View>
                ) : (
                  <View style={styles.blankMarker} />
                )}
                {cell.summary?.nudges ? <View style={styles.nudgeDot} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Modal transparent visible={detailOpen} animationType="fade" onRequestClose={() => setDetailOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setDetailOpen(false)}>
          <Pressable style={[styles.detailPanel, desktop && styles.detailPanelDesktop]} onPress={event => event.stopPropagation()}>
            <View style={styles.detailHeader}>
              <View>
                <Text style={styles.detailDate}>{selected?.label || selectedIso}</Text>
                <Text style={styles.detailMeta}>{selectedIso}</Text>
              </View>
              <Pressable onPress={() => setDetailOpen(false)} style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
                <Ionicons color={colors.ink} name="close" size={20} />
              </Pressable>
            </View>
            <View style={styles.rating}>
              {Array.from({ length: 5 }).map((_, index) => (
                <Ionicons key={index} color={selected && index < selected.rating ? colors.amber : colors.line} name="leaf" size={18} />
              ))}
            </View>
            {selected ? (
              <>
                <View style={styles.metrics}>
                  <Metric icon="chatbubbles-outline" text={`${selected.sessions} 次会话`} />
                  <Metric icon="notifications-outline" text={`${selected.nudges} 次提醒`} />
                </View>
                <Text style={styles.note}>{selected.note}</Text>
              </>
            ) : (
              <Text style={styles.note}>这一天还没有记录。</Text>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Metric({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.metric}>
      <Ionicons color={colors.moss} name={icon} size={17} />
      <Text style={styles.metricText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { flex: 1, gap: 10, padding: 14, paddingBottom: 14 },
  screenContentDesktop: { alignSelf: "center", maxWidth: 920, width: "100%" },
  monthPanel: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 8, borderWidth: 1, flex: 1, gap: 10, minHeight: 0, padding: 12 },
  monthHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  monthTitle: { color: colors.ink, fontFamily: font, fontSize: 24, fontWeight: "800", letterSpacing: 0 },
  monthMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "700", marginTop: 3 },
  todayBadge: { backgroundColor: colors.leaf, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  todayBadgeText: { color: colors.ink, fontFamily: font, fontSize: 12, fontWeight: "800" },
  weekRow: { flexDirection: "row" },
  weekday: { color: colors.muted, flex: 1, fontFamily: font, fontSize: 12, fontWeight: "800", textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 0 },
  dayCell: { alignItems: "center", aspectRatio: 1.45, borderColor: colors.line, borderRadius: 8, borderWidth: 1, justifyContent: "space-between", margin: "0.55%", padding: 7, position: "relative", width: "13.18%" },
  outsideCell: { backgroundColor: "#F0ECE1", opacity: 0.48 },
  selectedCell: { backgroundColor: colors.ink, borderColor: colors.ink },
  todayCell: { borderColor: colors.clay, borderWidth: 2 },
  dayNumber: { alignSelf: "flex-start", color: colors.ink, fontFamily: font, fontSize: 14, fontWeight: "800" },
  outsideText: { color: colors.muted },
  selectedText: { color: colors.surface },
  markerRow: { flexDirection: "row", gap: 2, width: "100%" },
  marker: { borderRadius: 99, flex: 1, height: 4 },
  markerOn: { backgroundColor: colors.amber },
  markerOff: { backgroundColor: colors.line },
  blankMarker: { height: 4 },
  nudgeDot: { backgroundColor: colors.clay, borderColor: colors.surface, borderRadius: 99, borderWidth: 1, height: 8, position: "absolute", right: 6, top: 6, width: 8 },
  scrim: { alignItems: "stretch", backgroundColor: "rgba(37,49,47,0.32)", flex: 1, justifyContent: "flex-end", padding: 14 },
  detailPanel: { backgroundColor: colors.quiet, borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 12, padding: 16 },
  detailPanelDesktop: { alignSelf: "flex-end", maxWidth: 360, width: "100%" },
  detailHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  detailDate: { color: colors.ink, fontFamily: font, fontSize: 22, fontWeight: "800" },
  detailMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "700", marginTop: 3 },
  rating: { flexDirection: "row", gap: 3 },
  closeButton: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 8, borderWidth: 1, height: 38, justifyContent: "center", width: 38 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { alignItems: "center", backgroundColor: colors.surface, borderRadius: 8, flexDirection: "row", gap: 7, paddingHorizontal: 10, paddingVertical: 8 },
  metricText: { color: colors.ink, fontFamily: font, fontSize: 13, fontWeight: "800" },
  note: { color: colors.muted, fontFamily: font, fontSize: 15, lineHeight: 23 },
  pressed: { transform: [{ scale: 0.98 }] }
});
