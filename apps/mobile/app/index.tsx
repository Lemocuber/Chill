import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, Vibration, View } from "react-native";
import type { AlertLevel, ChillEmotion, PipelineEvent, SessionState } from "@chill/shared";
import { Screen } from "@/components/Screen";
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

const levelLabel: Record<AlertLevel, string> = {
  none: "平稳",
  soft: "轻提醒",
  urgent: "马上停一下"
};

const signalBars = 32;

const playNudgeSignal = () => {
  if (Platform.OS === "web") {
    const webWindow = window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const AudioContextCtor = webWindow.AudioContext || webWindow.webkitAudioContext;
    if (!AudioContextCtor) return;
    const context = new AudioContextCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    oscillator.type = "sine";
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.04, context.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.3);
    oscillator.onended = () => context.close();
    return;
  }
  Vibration.vibrate([0, 70, 45, 70]);
};

export default function ListeningScreen() {
  const pipeline = useRef<ChillPipeline | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const stateRef = useRef<SessionState>("idle");
  const transcriptScroll = useRef<ScrollView | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;
  const { height, width } = useWindowDimensions();
  const [state, setState] = useState<SessionState>("idle");
  const [audio, setAudio] = useState("麦克风待命");
  const [errorText, setErrorText] = useState("");
  const [emotion, setEmotion] = useState<ChillEmotion>("unknown");
  const [partial, setPartial] = useState("");
  const [transcript, setTranscript] = useState("");
  const [level, setLevel] = useState<AlertLevel>("none");
  const [volume, setVolume] = useState(0);
  const [alert, setAlert] = useState<{ visible: boolean; text: string; level: AlertLevel }>({
    visible: false,
    text: "",
    level: "none"
  });

  const compact = height < 720 || width < 430;
  const finishing = state === "finishing";
  const active = state === "listening" || state === "connecting";
  const live = active || finishing;
  const stateLabel = useMemo(() => {
    if (state === "listening") return "守听中";
    if (state === "connecting") return "连接中";
    if (state === "finishing") return "收尾中";
    if (state === "error") return "需要处理";
    return "待命";
  }, [state]);
  const activeBars = live ? Math.round(Math.max(0, Math.min(1, volume)) * signalBars) : 0;
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.08] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.32, 0.08] });
  const mainIcon = live ? "radio" : state === "error" ? "alert-circle-outline" : "radio-outline";
  const actionLabel = active ? "停止" : finishing ? "收尾" : state === "error" ? "重启" : "开始";

  const releasePipeline = useCallback(() => {
    unsubscribe.current?.();
    unsubscribe.current = null;
    pipeline.current = null;
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (!live) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return undefined;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [live, pulse]);

  useEffect(() => {
    if (!alert.visible) return undefined;
    const timer = setTimeout(() => setAlert(current => ({ ...current, visible: false })), 12_000);
    return () => clearTimeout(timer);
  }, [alert.visible, alert.text]);

  useEffect(() => () => {
    unsubscribe.current?.();
    pipeline.current?.stop();
  }, []);

  useEffect(() => {
    if (!finishing) return undefined;
    const timer = setTimeout(() => {
      setErrorText("收尾超时，已停止。");
      setState("stopped");
      pipeline.current?.stop();
      releasePipeline();
    }, 16_000);
    return () => clearTimeout(timer);
  }, [finishing, releasePipeline]);

  const onEvent = useCallback((event: PipelineEvent) => {
    if (event.type === "session") {
      stateRef.current = event.state;
      setState(event.state);
      if (event.state === "stopped" || event.state === "error") {
        setVolume(0);
        releasePipeline();
      }
    }
    if (event.type === "audio") {
      setAudio(event.status === "permission" ? "等待授权" : event.status === "capturing" ? "已开启" : event.status === "stopped" ? "已停止" : event.status === "unsupported" ? "不支持" : "麦克风错误");
      if (event.status === "stopped" || event.status === "error" || event.status === "unsupported") setVolume(0);
      if (event.status === "error" || event.status === "unsupported") setErrorText(event.detail || "麦克风启动失败。");
    }
    if (event.type === "audio.volume") setVolume(event.volume);
    if (event.type === "emotion") setEmotion(event.emotion);
    if (event.type === "transcript.partial") {
      setPartial(event.text);
      setEmotion(event.emotion);
    }
    if (event.type === "transcript.final") {
      setPartial("");
      setEmotion(event.emotion);
      setTranscript(current => (current ? `${current} ${event.text}` : event.text));
    }
    if (event.type === "alert") {
      setLevel(event.level);
      setAlert({ visible: true, text: event.message, level: event.level });
      playNudgeSignal();
    }
    if (event.type === "decision") setLevel(event.decision.level);
    if (event.type === "error") {
      setErrorText(event.message);
      if (stateRef.current === "finishing") setState("stopped");
      else setState("error");
    }
  }, [releasePipeline]);

  const start = async () => {
    setErrorText("");
    setAudio("麦克风待命");
    setTranscript("");
    setPartial("");
    setLevel("none");
    setVolume(0);
    unsubscribe.current?.();
    pipeline.current?.stop();
    pipeline.current = await createPipeline();
    unsubscribe.current = pipeline.current.subscribe(onEvent);
    await pipeline.current.start();
  };

  const stop = async () => {
    stateRef.current = "finishing";
    await pipeline.current?.stop();
  };

  return (
    <Screen scroll={false} contentStyle={styles.screenContent}>
      <View style={styles.appShell}>
        <Pressable
          disabled={finishing}
          onPress={active ? stop : start}
          style={({ pressed }) => [
            styles.monitor,
            live && styles.monitorLive,
            level !== "none" && styles.monitorRisk,
            state === "error" && styles.monitorError,
            compact && styles.monitorCompact,
            pressed && !finishing && styles.pressed,
            finishing && styles.disabled
          ]}
        >
          <View style={styles.monitorHeader}>
            <Text style={styles.title}>监听</Text>
            <View style={[styles.statePill, live && styles.statePillLive, level !== "none" && styles.statePillRisk, state === "error" && styles.statePillError]}>
              <Text style={[styles.statePillText, (live || level !== "none" || state === "error") && styles.statePillTextActive]}>{stateLabel}</Text>
            </View>
          </View>

          <View style={[styles.listenTarget, compact && styles.listenTargetCompact]}>
            <View style={[styles.ringStage, compact && styles.ringStageCompact]}>
              <Animated.View style={[styles.outerRing, live && styles.outerRingLive, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
              <View style={[styles.innerRing, live && styles.innerRingLive, state === "error" && styles.innerRingError]}>
                <Ionicons color={live || state === "error" ? colors.surface : colors.moss} name={mainIcon} size={compact ? 28 : 34} />
                <Text style={[styles.listenTitle, compact && styles.listenTitleCompact, (live || state === "error") && styles.listenTitleLive]}>{actionLabel}</Text>
              </View>
            </View>
            <Text style={[styles.listenMeta, (live || state === "error") && styles.listenMetaLive]}>{finishing ? "请稍候" : active ? audio : "轻触"}</Text>
          </View>

          <View style={styles.signalRail}>
            {Array.from({ length: signalBars }).map((_, index) => (
              <View key={index} style={[styles.signalBar, index < activeBars && styles.signalBarOn, level === "urgent" && index < activeBars && styles.signalBarHot, { height: 10 + (index % 4) * (compact ? 7 : 10) }]} />
            ))}
          </View>

          <View style={styles.metrics}>
            <Metric label="情绪" value={emotionLabel[emotion]} />
            <Metric label="提醒" value={levelLabel[level]} />
            <Metric label="麦克风" value={audio} />
          </View>
        </Pressable>

        <View style={[styles.transcriptDock, compact && styles.transcriptDockCompact]}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.panelLabel}>对话</Text>
            {errorText ? (
              <Text style={styles.error} numberOfLines={1}>{errorText}</Text>
            ) : (
              <Ionicons color={colors.muted} name="chatbubble-ellipses-outline" size={17} />
            )}
          </View>
          <ScrollView
            ref={transcriptScroll}
            onContentSizeChange={() => transcriptScroll.current?.scrollToEnd({ animated: true })}
            showsVerticalScrollIndicator={false}
            style={styles.transcriptScroll}
          >
            <Text style={[styles.transcript, !transcript && !partial && styles.empty]}>
              {transcript || partial ? transcript : "等待转写"}
              {partial ? <Text style={styles.partial}> {partial}</Text> : null}
            </Text>
          </ScrollView>
        </View>
      </View>

      <Modal transparent visible={alert.visible} animationType="fade" onRequestClose={() => setAlert(current => ({ ...current, visible: false }))}>
        <View style={[styles.alertScreen, alert.level === "urgent" && styles.alertScreenHigh]}>
          <View style={styles.alertMark}>
            <Ionicons color={colors.surface} name="hand-left-outline" size={34} />
          </View>
          <Text style={styles.alertTitle}>先停一下</Text>
          <Text style={styles.alertText}>{alert.text || "语气放轻一点。"}</Text>
          <Pressable onPress={() => setAlert(current => ({ ...current, visible: false }))} style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}>
            <Ionicons color={colors.ink} name="checkmark" size={20} />
            <Text style={styles.dismissText}>我知道了</Text>
          </Pressable>
        </View>
      </Modal>
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { flex: 1, gap: 0, padding: 14, paddingBottom: 12 },
  appShell: { flex: 1, gap: 10, minHeight: 0 },
  monitorHeader: { alignItems: "center", alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", minHeight: 40 },
  title: { color: colors.ink, fontFamily: font, fontSize: 24, fontWeight: "800", letterSpacing: 0 },
  statePill: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 999, borderWidth: 1, minWidth: 76, paddingHorizontal: 12, paddingVertical: 7 },
  statePillLive: { backgroundColor: colors.moss, borderColor: colors.moss },
  statePillRisk: { backgroundColor: colors.amber, borderColor: colors.amber },
  statePillError: { backgroundColor: colors.clay, borderColor: colors.clay },
  statePillText: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "800" },
  statePillTextActive: { color: colors.surface },
  monitor: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 8, borderWidth: 1, flex: 1, gap: 14, justifyContent: "space-between", minHeight: 0, overflow: "hidden", padding: 14 },
  monitorCompact: { gap: 9, padding: 10 },
  monitorLive: { backgroundColor: "#F1F6E9", borderColor: colors.moss },
  monitorRisk: { backgroundColor: "#FAF1E4", borderColor: colors.amber },
  monitorError: { backgroundColor: "#F7E8E2", borderColor: colors.clay },
  listenTarget: { alignItems: "center", flexShrink: 1, gap: 8, justifyContent: "center", width: "100%" },
  listenTargetCompact: { gap: 5 },
  ringStage: { alignItems: "center", aspectRatio: 1, justifyContent: "center", maxWidth: 290, minWidth: 210, width: "62%" },
  ringStageCompact: { maxWidth: 220, minWidth: 172, width: "58%" },
  outerRing: { backgroundColor: colors.leaf, borderRadius: 999, height: "94%", position: "absolute", width: "94%" },
  outerRingLive: { backgroundColor: colors.moss },
  innerRing: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.leaf, borderRadius: 999, borderWidth: 16, gap: 5, height: "76%", justifyContent: "center", width: "76%" },
  innerRingLive: { backgroundColor: colors.moss, borderColor: "#DDE8C9" },
  innerRingError: { backgroundColor: colors.clay, borderColor: "#F2DDC3" },
  listenTitle: { color: colors.ink, fontFamily: font, fontSize: 34, fontWeight: "800", letterSpacing: 0 },
  listenTitleCompact: { fontSize: 28 },
  listenTitleLive: { color: colors.surface },
  listenMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "800", minHeight: 18, textAlign: "center" },
  listenMetaLive: { color: colors.moss },
  signalRail: { alignItems: "center", flexDirection: "row", gap: 3, height: 48, justifyContent: "center", width: "100%" },
  signalBar: { backgroundColor: "#DFD9CA", borderRadius: 99, width: 2 },
  signalBarOn: { backgroundColor: colors.moss },
  signalBarHot: { backgroundColor: colors.clay },
  metrics: { flexDirection: "row", gap: 8, maxWidth: 520, width: "100%" },
  metric: { backgroundColor: "rgba(255,253,247,0.62)", borderColor: colors.line, borderRadius: 8, borderWidth: 1, flex: 1, gap: 3, minWidth: 0, paddingHorizontal: 10, paddingVertical: 8 },
  metricLabel: { color: colors.muted, fontFamily: font, fontSize: 11, fontWeight: "800" },
  metricValue: { color: colors.ink, fontFamily: font, fontSize: 13, fontWeight: "800" },
  transcriptDock: { backgroundColor: "#F8F6EF", borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 8, minHeight: 168, padding: 12 },
  transcriptDockCompact: { minHeight: 134, padding: 10 },
  transcriptHeader: { alignItems: "center", flexDirection: "row", gap: 10, justifyContent: "space-between" },
  panelLabel: { color: colors.ink, fontFamily: font, fontSize: 13, fontWeight: "800" },
  transcriptScroll: { flex: 1, minHeight: 0 },
  transcript: { color: colors.muted, fontFamily: font, fontSize: 15, lineHeight: 23 },
  partial: { color: colors.ink, fontWeight: "700" },
  empty: { color: colors.muted },
  error: { color: colors.clay, flex: 1, fontFamily: font, fontSize: 12, fontWeight: "800", textAlign: "right" },
  pressed: { transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.72 },
  alertScreen: { alignItems: "center", backgroundColor: colors.clay, flex: 1, gap: 18, justifyContent: "center", padding: 28 },
  alertScreenHigh: { backgroundColor: "#9F574F" },
  alertMark: { alignItems: "center", backgroundColor: "rgba(255,253,247,0.22)", borderColor: "rgba(255,253,247,0.42)", borderRadius: 999, borderWidth: 1, height: 78, justifyContent: "center", width: 78 },
  alertTitle: { color: colors.surface, fontFamily: font, fontSize: 22, fontWeight: "800", letterSpacing: 0 },
  alertText: { color: colors.surface, fontFamily: font, fontSize: 38, fontWeight: "800", letterSpacing: 0, lineHeight: 48, maxWidth: 460, textAlign: "center" },
  dismiss: { alignItems: "center", backgroundColor: colors.surface, borderRadius: 8, flexDirection: "row", gap: 8, marginTop: 10, minWidth: 144, paddingHorizontal: 18, paddingVertical: 14 },
  dismissText: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800", textAlign: "center" }
});
