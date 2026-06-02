import { buildDecisionContext, decisionTriggerEmotions } from "@chill/shared";
import type { AlertLevel, ChillEmotion, DecisionInput, DecisionResult, PipelineEvent, TranscriptEvent } from "@chill/shared";
import { createAudioCapture, type AudioCapture } from "@/audio/capture";
import { getAsrWsUrl, getBackendUrl } from "@/lib/backend";
import type { ChillPipeline, PipelineListener } from "./types";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
const finishCloseMs = 12_500;
const stopSettleMs = 15_000;
const captureStopGraceMs = 1_500;
const volumeThrottleMs = 80;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const levels = ["none", "soft", "urgent"] as const;
const isLevel = (value: unknown): value is AlertLevel => levels.includes(value as AlertLevel);
const pcm16Volume = (chunk: ArrayBuffer) => {
  const view = new DataView(chunk);
  const samples = Math.floor(chunk.byteLength / 2);
  if (!samples) return 0;
  let energy = 0;
  for (let index = 0; index < samples; index += 1) {
    const sample = view.getInt16(index * 2, true) / 32768;
    energy += sample * sample;
  }
  return Math.min(1, Math.pow(Math.sqrt(energy / samples) / 0.18, 0.72));
};

export class BackendChillPipeline implements ChillPipeline {
  private listeners = new Set<PipelineListener>();
  private socket?: WebSocket;
  private capture?: AudioCapture;
  private finishTimer?: ReturnType<typeof setTimeout>;
  private settleTimer?: ReturnType<typeof setTimeout>;
  private sessionId = id("session");
  private startedAt = new Date().toISOString();
  private finals: string[] = [];
  private stopRequested = false;
  private settled = true;
  private volume = 0;
  private lastVolumeAt = 0;

  subscribe(listener: PipelineListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async start() {
    this.sessionId = id("session");
    this.startedAt = new Date().toISOString();
    this.finals = [];
    this.stopRequested = false;
    this.settled = false;
    this.volume = 0;
    this.lastVolumeAt = 0;
    this.clearTimers();
    this.emit({ type: "connection", status: "connecting", at: new Date().toISOString() });
    this.emit({ type: "session", state: "connecting", sessionId: this.sessionId, at: new Date().toISOString() });

    const socket = new WebSocket(await getAsrWsUrl(this.sessionId));
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (this.socket !== socket || this.settled) return;
      socket.send(JSON.stringify({ type: "client.start", sessionId: this.sessionId }));
      this.startAudio().catch(error => {
        this.emit({ type: "error", message: error instanceof Error ? error.message : "麦克风启动失败。", at: new Date().toISOString() });
        this.settle("error");
      });
    };
    socket.onmessage = event => {
      if (this.socket === socket && !this.settled) void this.handleMessage(event.data);
    };
    socket.onerror = () => {
      this.emit({
        type: "error",
        message: this.stopRequested ? "收尾超时，已停止。" : "后端连接出错。",
        at: new Date().toISOString()
      });
      if (!this.stopRequested) this.settle("error");
    };
    socket.onclose = () => this.settle(this.stopRequested ? "stopped" : "error");
  }

  async stop() {
    if (this.settled) {
      this.emit({ type: "session", state: "stopped", sessionId: this.sessionId, at: new Date().toISOString() });
      return;
    }
    if (this.stopRequested) return;
    this.stopRequested = true;
    this.emit({ type: "session", state: "finishing", sessionId: this.sessionId, at: new Date().toISOString() });
    await Promise.race([
      this.capture?.stop().catch(error =>
        this.emit({ type: "error", message: error instanceof Error ? error.message : "麦克风停止失败。", at: new Date().toISOString() })
      ),
      wait(captureStopGraceMs)
    ]);
    this.capture = undefined;

    this.settleTimer = setTimeout(() => {
      this.emit({ type: "error", message: "收尾超时，已停止。", at: new Date().toISOString() });
      this.settle("stopped");
    }, stopSettleMs);

    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: "client.finish" }));
      this.finishTimer = setTimeout(() => this.socket?.close(), finishCloseMs);
    } else if (this.socket?.readyState === WebSocket.CONNECTING) {
      this.finishTimer = setTimeout(() => this.socket?.close(), 250);
    } else {
      this.settle("stopped");
    }
  }

  private async startAudio() {
    this.capture = createAudioCapture({
      onChunk: chunk => {
        this.emitVolume(pcm16Volume(chunk));
        if (!this.stopRequested && this.socket?.readyState === WebSocket.OPEN) this.socket.send(chunk);
      },
      onStatus: status =>
        this.emit({
          type: "audio",
          status: status.status,
          detail: status.detail,
          at: new Date().toISOString()
        })
    });
    await this.capture.start();
    if (this.settled || this.stopRequested) {
      await this.capture.stop();
      this.capture = undefined;
      return;
    }
    this.emit({ type: "session", state: "listening", sessionId: this.sessionId, at: new Date().toISOString() });
  }

  private async handleMessage(data: unknown) {
    const raw = typeof data === "string" ? data : "";
    if (!raw) return;
    const event = JSON.parse(raw) as PipelineEvent | TranscriptEvent;
    if (event.type === "error" && this.stopRequested) {
      this.emit({ ...event, message: "收尾异常，已停止。" });
      return;
    }
    if (event.type === "session" && (event.state === "stopped" || event.state === "error")) {
      if (event.state === "error" && this.stopRequested) {
        this.emit({ type: "error", message: "收尾异常，已停止。", at: event.at });
        this.settle("stopped");
        return;
      }
      this.emit(event);
      this.settle(event.state);
      return;
    }
    this.emit(event as PipelineEvent);
    if (event.type === "transcript.final") {
      const latest = event.text.trim();
      if (!latest) {
        console.info(`[Chill] skipped decision for empty final transcript in ${this.sessionId}`);
        return;
      }
      const context = this.buildContext();
      this.finals = [...this.finals, latest];
      if (!this.shouldTriggerDecision(event.emotion)) {
        console.info(`[Chill] skipped decision for non-negative emotion "${event.emotion}" in ${this.sessionId}`);
        return;
      }
      await this.decide({ ...event, text: latest }, context);
    }
  }

  private shouldTriggerDecision(emotion: ChillEmotion) {
    return decisionTriggerEmotions.includes(emotion as typeof decisionTriggerEmotions[number]);
  }

  private buildContext() {
    return buildDecisionContext(this.finals);
  }

  private async decide(event: TranscriptEvent, context: string) {
    const input: DecisionInput = {
      sessionId: this.sessionId,
      latest: event.text,
      context,
      sessionStartedAt: this.startedAt
    };
    const response = await fetch(`${await getBackendUrl()}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    if (!response.ok) return;
    const raw = await response.json() as Partial<DecisionResult> & Record<string, unknown>;
    const alert = raw.alert === true;
    const decision: DecisionResult = {
      id: typeof raw.id === "string" ? raw.id : id("decision"),
      sessionId: typeof raw.sessionId === "string" ? raw.sessionId : this.sessionId,
      alert,
      level: alert ? (isLevel(raw.level) && raw.level !== "none" ? raw.level : "soft") : "none",
      message: alert && typeof raw.message === "string" ? raw.message : null,
      provider: raw.provider === "deepseek" ? "deepseek" : "mock",
      latencyMs: typeof raw.latencyMs === "number" ? raw.latencyMs : 0,
      at: typeof raw.at === "string" ? raw.at : new Date().toISOString()
    };
    this.emit({ type: "decision", decision });
    if (decision.alert && decision.message) {
      this.emit({
        id: id("alert"),
        type: "alert",
        sessionId: this.sessionId,
        message: decision.message,
        level: decision.level,
        at: new Date().toISOString()
      });
    }
  }

  private emit(event: PipelineEvent) {
    this.listeners.forEach(listener => listener(event));
  }

  private emitVolume(next: number) {
    const now = Date.now();
    this.volume = this.volume * 0.68 + next * 0.32;
    if (now - this.lastVolumeAt < volumeThrottleMs) return;
    this.lastVolumeAt = now;
    this.emit({ type: "audio.volume", volume: this.volume, at: new Date(now).toISOString() });
  }

  private clearTimers() {
    if (this.finishTimer) clearTimeout(this.finishTimer);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.finishTimer = undefined;
    this.settleTimer = undefined;
  }

  private settle(state: "stopped" | "error") {
    if (this.settled) return;
    this.settled = true;
    this.clearTimers();
    this.capture?.stop().catch(() => undefined);
    this.capture = undefined;
    const socket = this.socket;
    this.socket = undefined;
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) socket.close();
    this.emit({ type: "connection", status: "offline", at: new Date().toISOString() });
    this.emit({ type: "session", state, sessionId: this.sessionId, at: new Date().toISOString() });
  }
}
