import { WebSocket } from "ws";
import { appConfig } from "./config.js";

export type NormalizedAsrEvent = Record<string, unknown> & { type: string };
export type QwenLifecycleSnapshot = {
  finishRequested: boolean;
  sessionFinished: boolean;
  providerErrorSeen: boolean;
  activitySeen: boolean;
  finalTranscriptSeen: boolean;
};

const cleanCloseCodes = new Set([1000, 1001, 1005]);

export const qwenFinishEvent = () => ({
  event_id: `finish_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
  type: "session.finish"
});

export const qwenCloseDecision = (state: QwenLifecycleSnapshot, code?: number) => {
  if (state.sessionFinished) return { sendError: false, closeCode: 1000, reason: "session.finished" };
  if (state.providerErrorSeen) return { sendError: false, closeCode: 1011, reason: "provider_error_reported" };
  if (state.finishRequested && (state.finalTranscriptSeen || !state.activitySeen || cleanCloseCodes.has(code || 1005))) {
    return { sendError: false, closeCode: 1000, reason: state.finalTranscriptSeen ? "finished_after_final_transcript" : "finished_without_speech" };
  }
  if (state.finishRequested) {
    return {
      sendError: true,
      closeCode: 1011,
      reason: "closed_before_final_transcript",
      message: "Qwen closed before a final transcript arrived after stop."
    };
  }
  return {
    sendError: true,
    closeCode: 1011,
    reason: "unexpected_provider_close",
    message: "Qwen realtime ASR connection closed unexpectedly."
  };
};

export const qwenFinishTimeoutDecision = (state: QwenLifecycleSnapshot) => {
  if (state.sessionFinished) return { sendError: false, closeCode: 1000, reason: "session.finished" };
  if (state.providerErrorSeen) return { sendError: false, closeCode: 1011, reason: "provider_error_reported" };
  if (state.finalTranscriptSeen || !state.activitySeen) {
    return { sendError: false, closeCode: 1000, reason: state.finalTranscriptSeen ? "timeout_after_final_transcript" : "timeout_without_speech" };
  }
  return {
    sendError: true,
    closeCode: 1011,
    reason: "timeout_before_final_transcript",
    message: "Timed out waiting for Qwen final transcript after stop."
  };
};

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
  const transcriptionFailed = raw.type === "conversation.item.input_audio_transcription.failed";
  if (raw.type === "error" || error || transcriptionFailed) {
    return {
      type: "error",
      provider: "qwen",
      providerEventType: raw.type,
      providerEventId: raw.event_id,
      message: String(raw.message || error?.message || "Qwen realtime ASR error"),
      at: new Date().toISOString()
    };
  }
  return { ...raw, type: String(raw.type || "provider.event") };
};
