import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import type { ChillEmotion, PipelineEvent, RiskLevel, SessionState } from "@chill/shared";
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

const riskLabel: Record<RiskLevel, string> = {
  none: "平稳",
  low: "留意",
  medium: "需要提醒",
  high: "马上停一下"
};

const riskWeight: Record<RiskLevel, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3
};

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
  const pulse = useRef(new Animated.Value(0)).current;
  const [state, setState] = useState<SessionState>("idle");
  const [connection, setConnection] = useState("未连接");
  const [audio, setAudio] = useState("麦克风待命");
  const [errorText, setErrorText] = useState("");
  const [emotion, setEmotion] = useState<ChillEmotion>("unknown");
  const [partial, setPartial] = useState("");
  const [transcript, setTranscript] = useState("");
  const [risk, setRisk] = useState<RiskLevel>("none");
  const [alert, setAlert] = useState<{ visible: boolean; text: string; risk: RiskLevel }>({
    visible: false,
    text: "",
    risk: "none"
  });

  const live = state === "listening" || state === "connecting" || state === "finishing";
  const stateLabel = useMemo(() => {
    if (state === "listening") return "守听中";
    if (state === "connecting") return "连接中";
    if (state === "finishing") return "收尾中";
    if (state === "error") return "需要处理";
    return "轻触开始";
  }, [state]);
  const connectionLabel = connection.includes("在线") ? "在线" : connection.includes("模拟") ? "本机" : connection.includes("连接") ? "连接中" : "离线";
  const connectionTone = connection.includes("在线") ? styles.dotOk : connection.includes("模拟") ? styles.dotMock : connection.includes("连接") ? styles.dotLive : styles.dotIdle;
  const activeBars = Math.min(12, (live ? 4 : 1) + riskWeight[risk] * 2 + (partial ? 2 : 0));
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.08] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.32, 0.08] });
  const mainIcon = live ? "radio" : state === "error" ? "alert-circle-outline" : "radio-outline";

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

  const onEvent = useCallback((event: PipelineEvent) => {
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
      setTranscript(current => (current ? `${current} ${event.text}` : event.text));
    }
    if (event.type === "alert") {
      setRisk(event.risk);
      setAlert({ visible: true, text: event.nudge, risk: event.risk });
      playNudgeSignal();
    }
    if (event.type === "decision") setRisk(event.decision.risk);
    if (event.type === "error") {
      setState("error");
      setErrorText(event.message);
    }
  }, []);

  const start = async () => {
    setErrorText("");
    setAudio("麦克风待命");
    setTranscript("");
    setPartial("");
    setRisk("none");
    unsubscribe.current?.();
    pipeline.current = await createPipeline();
    unsubscribe.current = pipeline.current.subscribe(onEvent);
    await pipeline.current.start();
  };

  const stop = async () => {
    await pipeline.current?.stop();
    unsubscribe.current?.();
    unsubscribe.current = null;
    pipeline.current = null;
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>Chill</Text>
          <Text style={styles.title}>家庭对话</Text>
        </View>
        <View style={styles.connectionBadge}>
          <View style={[styles.connectionDot, connectionTone]} />
          <Text style={styles.connectionText}>{connectionLabel}</Text>
        </View>
      </View>

      <View style={[styles.monitor, live && styles.monitorLive, risk !== "none" && styles.monitorRisk, state === "error" && styles.monitorError]}>
        <View style={styles.monitorTop}>
          <Text style={styles.monitorLabel}>{stateLabel}</Text>
          <Text style={styles.monitorMeta}>{emotionLabel[emotion]} · {riskLabel[risk]}</Text>
        </View>

        <Pressable onPress={live ? stop : start} style={({ pressed }) => [styles.listenButton, pressed && styles.pressed]}>
          <View style={styles.ringStage}>
            <Animated.View style={[styles.outerRing, live && styles.outerRingLive, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
            <View style={[styles.innerRing, live && styles.innerRingLive, state === "error" && styles.innerRingError]}>
              <Ionicons color={live ? colors.surface : state === "error" ? colors.surface : colors.moss} name={mainIcon} size={34} />
              <Text style={[styles.listenTitle, live && styles.listenTitleLive]}>{live ? "正在守听" : state === "error" ? "重新开始" : "开始监听"}</Text>
              <Text style={[styles.listenMeta, live && styles.listenMetaLive]}>{live ? audio : "待命"}</Text>
            </View>
          </View>
        </Pressable>

        <View style={styles.signalRail}>
          {Array.from({ length: 12 }).map((_, index) => (
            <View key={index} style={[styles.signalBar, index < activeBars && styles.signalBarOn, risk === "high" && index < activeBars && styles.signalBarHot, { height: 12 + (index % 4) * 10 }]} />
          ))}
        </View>
      </View>

      <View style={styles.transcriptPanel}>
        <View style={styles.transcriptHeader}>
          <Text style={styles.panelLabel}>对话流</Text>
          <Ionicons color={colors.muted} name="chatbubble-ellipses-outline" size={18} />
        </View>
        <Text style={[styles.transcript, !transcript && !partial && styles.empty]}>
          {transcript || partial ? transcript : "等待转写"}
          {partial ? <Text style={styles.partial}> {partial}</Text> : null}
        </Text>
        {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
      </View>

      <Modal transparent visible={alert.visible} animationType="fade" onRequestClose={() => setAlert(current => ({ ...current, visible: false }))}>
        <View style={[styles.alertScreen, alert.risk === "high" && styles.alertScreenHigh]}>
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

const styles = StyleSheet.create({
  header: { alignItems: "center", flexDirection: "row", gap: 14, justifyContent: "space-between" },
  kicker: { color: colors.moss, fontFamily: font, fontSize: 13, fontWeight: "800", letterSpacing: 0 },
  title: { color: colors.ink, fontFamily: font, fontSize: 30, fontWeight: "800", letterSpacing: 0, marginTop: 2 },
  connectionBadge: { alignItems: "center", backgroundColor: "rgba(255,253,247,0.72)", borderColor: colors.line, borderRadius: 999, borderWidth: 1, flexDirection: "row", gap: 7, paddingHorizontal: 10, paddingVertical: 7 },
  connectionDot: { borderRadius: 99, height: 7, width: 7 },
  dotIdle: { backgroundColor: colors.muted },
  dotLive: { backgroundColor: colors.amber },
  dotOk: { backgroundColor: colors.blue },
  dotMock: { backgroundColor: colors.clay },
  connectionText: { color: colors.muted, fontFamily: font, fontSize: 12, fontWeight: "800" },
  monitor: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 18, minHeight: 430, overflow: "hidden", padding: 18 },
  monitorLive: { backgroundColor: "#F1F6E9", borderColor: colors.moss },
  monitorRisk: { backgroundColor: "#FAF1E4", borderColor: colors.amber },
  monitorError: { backgroundColor: "#F7E8E2", borderColor: colors.clay },
  monitorTop: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", width: "100%" },
  monitorLabel: { color: colors.ink, fontFamily: font, fontSize: 15, fontWeight: "800" },
  monitorMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "800" },
  listenButton: { alignItems: "center", justifyContent: "center", maxWidth: 360, width: "100%" },
  ringStage: { alignItems: "center", aspectRatio: 1, justifyContent: "center", maxWidth: 320, minWidth: 230, width: "82%" },
  outerRing: { backgroundColor: colors.leaf, borderRadius: 999, height: "94%", position: "absolute", width: "94%" },
  outerRingLive: { backgroundColor: colors.moss },
  innerRing: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.leaf, borderRadius: 999, borderWidth: 18, gap: 7, height: "76%", justifyContent: "center", width: "76%" },
  innerRingLive: { backgroundColor: colors.moss, borderColor: "#DDE8C9" },
  innerRingError: { backgroundColor: colors.clay, borderColor: "#F2DDC3" },
  listenTitle: { color: colors.ink, fontFamily: font, fontSize: 30, fontWeight: "800", letterSpacing: 0 },
  listenTitleLive: { color: colors.surface },
  listenMeta: { color: colors.muted, fontFamily: font, fontSize: 13, fontWeight: "800" },
  listenMetaLive: { color: colors.leaf },
  signalRail: { alignItems: "center", flexDirection: "row", gap: 6, height: 54, justifyContent: "center", width: "100%" },
  signalBar: { backgroundColor: "#DFD9CA", borderRadius: 99, width: 9 },
  signalBarOn: { backgroundColor: colors.moss },
  signalBarHot: { backgroundColor: colors.clay },
  pressed: { transform: [{ scale: 0.98 }] },
  panelLabel: { color: colors.ink, fontFamily: font, fontSize: 13, fontWeight: "800" },
  transcriptPanel: { backgroundColor: "#F8F6EF", borderColor: colors.line, borderRadius: 8, borderWidth: 1, gap: 10, padding: 16 },
  transcriptHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  transcript: { color: colors.muted, fontFamily: font, fontSize: 16, lineHeight: 27, minHeight: 132 },
  partial: { color: colors.ink, fontWeight: "700" },
  empty: { color: colors.muted },
  error: { color: colors.clay, fontFamily: font, fontSize: 13, fontWeight: "800", lineHeight: 20 },
  alertScreen: { alignItems: "center", backgroundColor: colors.clay, flex: 1, gap: 18, justifyContent: "center", padding: 28 },
  alertScreenHigh: { backgroundColor: "#9F574F" },
  alertMark: { alignItems: "center", backgroundColor: "rgba(255,253,247,0.22)", borderColor: "rgba(255,253,247,0.42)", borderRadius: 999, borderWidth: 1, height: 78, justifyContent: "center", width: 78 },
  alertTitle: { color: colors.surface, fontFamily: font, fontSize: 22, fontWeight: "800", letterSpacing: 0 },
  alertText: { color: colors.surface, fontFamily: font, fontSize: 38, fontWeight: "800", letterSpacing: 0, lineHeight: 48, maxWidth: 460, textAlign: "center" },
  dismiss: { alignItems: "center", backgroundColor: colors.surface, borderRadius: 8, flexDirection: "row", gap: 8, marginTop: 10, minWidth: 144, paddingHorizontal: 18, paddingVertical: 14 },
  dismissText: { color: colors.ink, fontFamily: font, fontSize: 16, fontWeight: "800", textAlign: "center" }
});
