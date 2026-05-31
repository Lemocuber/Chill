import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AlertEvent, ChillEmotion, PipelineEvent, SessionState, TranscriptEvent } from "@chill/shared";
import { Card } from "@/components/Card";
import { PageTitle, Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { createPipeline, type ChillPipeline } from "@/pipeline";
import { colors, font } from "@/theme";

const emotionLabel: Record<ChillEmotion, string> = {
  neutral: "平稳",
  happy: "轻松",
  sad: "低落",
  angry: "紧绷",
  fearful: "担心",
  disgusted: "抗拒",
  surprised: "意外",
  unknown: "未知"
};

export default function ListeningScreen() {
  const pipeline = useRef<ChillPipeline | null>(null);
  const [state, setState] = useState<SessionState>("idle");
  const [connection, setConnection] = useState("未连接");
  const [audio, setAudio] = useState("麦克风待命");
  const [errorText, setErrorText] = useState("");
  const [emotion, setEmotion] = useState<ChillEmotion>("unknown");
  const [partial, setPartial] = useState("");
  const [events, setEvents] = useState<Array<TranscriptEvent | AlertEvent>>([]);
  const [nudge, setNudge] = useState("开始后，这里会显示温和提醒。");

  const live = state === "listening" || state === "connecting" || state === "finishing";
  const stateLabel = useMemo(() => {
    if (state === "listening") return "正在倾听";
    if (state === "connecting") return "连接中";
    if (state === "finishing") return "收尾中";
    if (state === "error") return "需要处理";
    return "已暂停";
  }, [state]);

  useEffect(() => () => {
    pipeline.current?.stop();
  }, []);

  const onEvent = (event: PipelineEvent) => {
    if (event.type === "connection") {
      setConnection(event.status === "connected" ? "Qwen 在线" : event.status === "mock" ? "ASR 模拟" : event.status === "connecting" ? "连接 Qwen" : "离线");
    }
    if (event.type === "session") setState(event.state);
    if (event.type === "audio") {
      setAudio(event.status === "permission" ? "等待授权" : event.status === "capturing" ? "麦克风已开启" : event.status === "stopped" ? "麦克风已停止" : event.status === "unsupported" ? "平台不支持" : "麦克风错误");
      if (event.status === "error" || event.status === "unsupported") setErrorText(event.detail || "麦克风启动失败。");
    }
    if (event.type === "emotion") setEmotion(event.emotion);
    if (event.type === "transcript.partial") {
      setPartial(event.text);
      setEmotion(event.emotion);
    }
    if (event.type === "transcript.final") {
      setPartial("");
      setEmotion(event.emotion);
      setEvents(current => [event, ...current].slice(0, 8));
    }
    if (event.type === "alert") {
      setNudge(event.nudge);
      setEvents(current => [event, ...current].slice(0, 8));
    }
    if (event.type === "error") {
      setState("error");
      setErrorText(event.message);
    }
  };

  const start = async () => {
    setErrorText("");
    setAudio("麦克风待命");
    pipeline.current = await createPipeline();
    pipeline.current.subscribe(onEvent);
    await pipeline.current.start();
  };

  const stop = async () => {
    await pipeline.current?.stop();
    pipeline.current = null;
  };

  return (
    <Screen>
      <PageTitle title="家庭对话监听" subtitle="主动开始、随时停止。当前版本用于前台测试和本地调试。" />

      <Card tone="leaf">
        <View style={styles.monitorHeader}>
          <StatusPill label={stateLabel} tone={live ? "live" : state === "error" ? "warn" : "idle"} />
          <StatusPill label={connection} tone={connection.includes("在线") ? "ok" : connection.includes("模拟") ? "warn" : "idle"} />
          <StatusPill label={audio} tone={audio.includes("开启") ? "ok" : audio.includes("错误") || audio.includes("不支持") ? "warn" : "idle"} />
        </View>
        <View style={styles.meter}>
          <Text style={styles.meterText}>{emotionLabel[emotion]}</Text>
          <Text style={styles.meterSub}>当前情绪标签</Text>
        </View>
        <View style={styles.controls}>
          <Pressable disabled={live} onPress={start} style={({ pressed }) => [styles.button, styles.start, pressed && styles.pressed, live && styles.disabled]}>
            <Ionicons color={colors.surface} name="play" size={20} />
            <Text style={styles.primaryText}>开始</Text>
          </Pressable>
          <Pressable disabled={!live} onPress={stop} style={({ pressed }) => [styles.button, styles.stop, pressed && styles.pressed, !live && styles.disabled]}>
            <Ionicons color={colors.ink} name="stop" size={20} />
            <Text style={styles.secondaryText}>停止</Text>
          </Pressable>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>轻提醒</Text>
        <Text style={styles.nudge}>{nudge}</Text>
        <Text style={styles.helper}>{errorText || "冷却时间 45 秒；提醒只作为暂停和放轻语气的建议。"}</Text>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>实时片段</Text>
        <Text style={[styles.partial, !partial && styles.empty]}>{partial || "等待新的语音片段..."}</Text>
        <View style={styles.eventList}>
          {events.map(event => (
            <View key={event.id} style={styles.eventRow}>
              <Ionicons color={event.type === "alert" ? colors.clay : colors.blue} name={event.type === "alert" ? "notifications-outline" : "chatbubble-ellipses-outline"} size={18} />
              <View style={styles.eventCopy}>
                <Text style={styles.eventText}>{event.type === "alert" ? event.nudge : event.text}</Text>
                <Text style={styles.eventMeta}>{event.type === "alert" ? "提醒已显示" : `情绪：${emotionLabel[event.emotion]}`}</Text>
              </View>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  monitorHeader: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "space-between" },
  meter: { alignItems: "center", gap: 6, paddingVertical: 26 },
  meterText: { color: colors.ink, fontFamily: font, fontSize: 42, fontWeight: "800", letterSpacing: 0 },
  meterSub: { color: colors.muted, fontFamily: font, fontSize: 14, fontWeight: "700" },
  controls: { flexDirection: "row", gap: 12 },
  button: { alignItems: "center", borderRadius: 8, flex: 1, flexDirection: "row", gap: 8, justifyContent: "center", minHeight: 52 },
  start: { backgroundColor: colors.moss },
  stop: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1 },
  disabled: { opacity: 0.42 },
  pressed: { transform: [{ scale: 0.98 }] },
  primaryText: { color: colors.surface, fontFamily: font, fontSize: 16, fontWeight: "800" },
  secondaryText: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800" },
  sectionTitle: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800", marginBottom: 8 },
  nudge: { color: colors.ink, fontFamily: font, fontSize: 26, fontWeight: "800", lineHeight: 34 },
  helper: { color: colors.muted, fontFamily: font, fontSize: 13, lineHeight: 20, marginTop: 10 },
  partial: { backgroundColor: colors.quiet, borderRadius: 8, color: colors.ink, fontFamily: font, fontSize: 18, lineHeight: 26, minHeight: 58, padding: 12 },
  empty: { color: colors.muted },
  eventList: { gap: 12, marginTop: 14 },
  eventRow: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 10, paddingTop: 12 },
  eventCopy: { flex: 1, gap: 3 },
  eventText: { color: colors.ink, fontFamily: font, fontSize: 15, fontWeight: "700", lineHeight: 22 },
  eventMeta: { color: colors.muted, fontFamily: font, fontSize: 12 }
});
