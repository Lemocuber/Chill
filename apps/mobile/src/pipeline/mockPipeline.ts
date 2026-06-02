import { decisionTriggerEmotions, gentleNudges } from "@chill/shared";
import type { ChillEmotion, DecisionResult, PipelineEvent, TranscriptEvent } from "@chill/shared";
import type { ChillPipeline, PipelineListener } from "./types";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

export class MockChillPipeline implements ChillPipeline {
  private listeners = new Set<PipelineListener>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private volumeTimer?: ReturnType<typeof setInterval>;
  private sessionId = id("session");
  private startedAt = new Date().toISOString();

  subscribe(listener: PipelineListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async start() {
    this.sessionId = id("session");
    this.startedAt = new Date().toISOString();
    this.emit({ type: "connection", status: "mock", detail: "本机模拟事件", at: new Date().toISOString() });
    this.emit({ type: "session", state: "listening", sessionId: this.sessionId, at: new Date().toISOString() });
    this.startVolume();
    [
      { text: "我们先把题目读一遍。", emotion: "neutral", delay: 700 },
      { text: "你可以慢慢说，我在听。", emotion: "happy", delay: 2300 },
      { text: "我刚才有点急，先停一下。", emotion: "angry", delay: 4100 }
    ].forEach(item => this.queueTranscript(item.text, item.emotion as ChillEmotion, item.delay));
  }

  async stop() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.volumeTimer) clearInterval(this.volumeTimer);
    this.volumeTimer = undefined;
    this.emit({ type: "audio.volume", volume: 0, at: new Date().toISOString() });
    this.emit({ type: "session", state: "stopped", sessionId: this.sessionId, at: new Date().toISOString() });
  }

  private queueTranscript(text: string, emotion: ChillEmotion, delay: number) {
    this.timers.push(setTimeout(() => {
      const partial = this.transcript("transcript.partial", text.slice(0, Math.ceil(text.length / 2)), emotion);
      this.emit(partial);
      this.emit({ type: "emotion", sessionId: this.sessionId, emotion, at: new Date().toISOString() });
      this.timers.push(setTimeout(() => {
        const final = this.transcript("transcript.final", text, emotion);
        this.emit(final);
        if (decisionTriggerEmotions.includes(emotion as typeof decisionTriggerEmotions[number])) this.emitDecision(text);
      }, 420));
    }, delay));
  }

  private transcript(type: TranscriptEvent["type"], text: string, emotion: ChillEmotion): TranscriptEvent {
    return { id: id(type), type, sessionId: this.sessionId, text, emotion, at: new Date().toISOString() };
  }

  private emitDecision(text: string) {
    const decision: DecisionResult = {
      id: id("decision"),
      sessionId: this.sessionId,
      alert: true,
      level: "soft",
      message: gentleNudges[0],
      provider: "mock",
      latencyMs: 240,
      at: new Date().toISOString()
    };
    this.emit({ type: "decision", decision });
    this.emit({
      id: id("alert"),
      type: "alert",
      sessionId: this.sessionId,
      message: decision.message || "语气放轻一点。",
      level: decision.level,
      at: new Date().toISOString()
    });
  }

  private startVolume() {
    if (this.volumeTimer) clearInterval(this.volumeTimer);
    let tick = 0;
    this.volumeTimer = setInterval(() => {
      tick += 1;
      const phrase = Math.sin(tick * 0.75) * 0.34 + Math.sin(tick * 1.7) * 0.18 + 0.38;
      this.emit({ type: "audio.volume", volume: Math.max(0.04, Math.min(0.92, phrase)), at: new Date().toISOString() });
    }, 110);
  }

  private emit(event: PipelineEvent) {
    this.listeners.forEach(listener => listener(event));
  }
}
