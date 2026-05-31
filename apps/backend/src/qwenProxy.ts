import { WebSocket } from "ws";
import { appConfig } from "./config.js";

export type NormalizedAsrEvent = Record<string, unknown> & { type: string };

export const qwenSessionUpdate = () => ({
  event_id: `session_update_${Date.now()}`,
  type: "session.update",
  session: {
    modalities: ["text"],
    input_audio_format: appConfig.qwen.audioFormat,
    sample_rate: appConfig.qwen.sampleRate,
    input_audio_transcription: { language: "zh" },
    turn_detection: { type: "server_vad", threshold: 0.0, silence_duration_ms: 400 }
  }
});

export const connectQwen = () =>
  new WebSocket(`${appConfig.qwen.baseUrl}?model=${encodeURIComponent(appConfig.qwen.model)}`, {
    headers: {
      Authorization: `Bearer ${appConfig.qwen.apiKey}`,
      "OpenAI-Beta": "realtime=v1"
    }
  });

export const toQwenAudioAppend = (data: Buffer) => ({
  event_id: `audio_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
  type: "input_audio_buffer.append",
  audio: data.toString("base64")
});

export const normalizeAsrEvent = (event: unknown): NormalizedAsrEvent => {
  const raw = typeof event === "object" && event ? (event as Record<string, unknown>) : {};
  const error = typeof raw.error === "object" && raw.error ? (raw.error as Record<string, unknown>) : null;
  if (raw.type === "error" || error) {
    return {
      type: "error",
      provider: "qwen",
      providerEventId: raw.event_id,
      message: String(raw.message || error?.message || "Qwen realtime ASR error"),
      at: new Date().toISOString()
    };
  }
  return { ...raw, type: String(raw.type || "provider.event") };
};
