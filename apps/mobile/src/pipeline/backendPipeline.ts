import type { DecisionInput, PipelineEvent, TranscriptEvent } from "@chill/shared";
import { createAudioCapture, type AudioCapture } from "@/audio/capture";
import { asrWsUrl, backendUrl } from "@/lib/backend";
import type { ChillPipeline, PipelineListener } from "./types";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

export class BackendChillPipeline implements ChillPipeline {
  private listeners = new Set<PipelineListener>();
  private socket?: WebSocket;
  private capture?: AudioCapture;
  private finishTimer?: ReturnType<typeof setTimeout>;
  private sessionId = id("session");
  private startedAt = new Date().toISOString();
  private finals: string[] = [];
  private lastAlertAt?: string;

  subscribe(listener: PipelineListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async start() {
    this.sessionId = id("session");
    this.startedAt = new Date().toISOString();
    this.finals = [];
    this.emit({ type: "connection", status: "connecting", at: new Date().toISOString() });
    this.emit({ type: "session", state: "connecting", sessionId: this.sessionId, at: new Date().toISOString() });

    this.socket = new WebSocket(asrWsUrl(this.sessionId));
    this.socket.binaryType = "arraybuffer";
    this.socket.onopen = () => {
      this.socket?.send(JSON.stringify({ type: "client.start", sessionId: this.sessionId }));
      this.startAudio().catch(error => {
        this.emit({ type: "error", message: error instanceof Error ? error.message : "麦克风启动失败。", at: new Date().toISOString() });
        this.socket?.close();
      });
    };
    this.socket.onmessage = event => this.handleMessage(event.data);
    this.socket.onerror = () => this.emit({ type: "error", message: "后端连接出错，已保留本次界面状态。", at: new Date().toISOString() });
    this.socket.onclose = () => {
      if (this.finishTimer) clearTimeout(this.finishTimer);
      this.emit({ type: "connection", status: "offline", at: new Date().toISOString() });
      this.emit({ type: "session", state: "stopped", sessionId: this.sessionId, at: new Date().toISOString() });
    };
  }

  async stop() {
    this.emit({ type: "session", state: "finishing", sessionId: this.sessionId, at: new Date().toISOString() });
    await this.capture?.stop();
    this.capture = undefined;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: "client.finish" }));
      this.finishTimer = setTimeout(() => this.socket?.close(), 12_500);
    } else {
      this.emit({ type: "session", state: "stopped", sessionId: this.sessionId, at: new Date().toISOString() });
    }
  }

  private async startAudio() {
    this.capture = createAudioCapture({
      onChunk: chunk => {
        if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(chunk);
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
    this.emit({ type: "session", state: "listening", sessionId: this.sessionId, at: new Date().toISOString() });
  }

  private async handleMessage(data: unknown) {
    const raw = typeof data === "string" ? data : "";
    if (!raw) return;
    const event = JSON.parse(raw) as PipelineEvent | TranscriptEvent;
    this.emit(event as PipelineEvent);
    if (event.type === "transcript.final") {
      this.finals = [...this.finals.slice(-5), event.text];
      await this.decide(event);
    }
  }

  private async decide(event: TranscriptEvent) {
    const input: DecisionInput = {
      sessionId: this.sessionId,
      transcript: event.text,
      recentTranscripts: this.finals,
      emotion: event.emotion,
      lastAlertAt: this.lastAlertAt,
      sessionStartedAt: this.startedAt
    };
    const response = await fetch(`${backendUrl}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    if (!response.ok) return;
    const decision = await response.json();
    this.emit({ type: "decision", decision });
    if (decision.nudge && decision.risk !== "none") {
      this.lastAlertAt = new Date().toISOString();
      this.emit({
        id: id("alert"),
        type: "alert",
        sessionId: this.sessionId,
        nudge: decision.nudge,
        reasonCode: decision.reasonCode,
        risk: decision.risk,
        at: this.lastAlertAt
      });
    }
  }

  private emit(event: PipelineEvent) {
    this.listeners.forEach(listener => listener(event));
  }
}
