import type { IncomingMessage, Server } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { ChillEmotion, TranscriptEvent } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendBinary, appendJsonl, ensureSession } from "./storage.js";
import {
  connectQwen,
  normalizeAsrEvent,
  qwenCloseDecision,
  qwenFinishEvent,
  qwenFinishTimeoutDecision,
  qwenSessionUpdate,
  toQwenAudioAppend
} from "./qwenProxy.js";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
const finishDrainMs = 12_000;

const send = (ws: WebSocket, value: unknown) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value));
};

const now = () => new Date().toISOString();

const toBuffer = (data: RawData) => {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
};

const parseClientEvent = (data: RawData) => {
  try {
    return JSON.parse(toBuffer(data).toString()) as { type?: string };
  } catch {
    return {};
  }
};

const storeAudioChunk = async (sessionId: string, data: Buffer, sequence: number, forwarded: boolean) => {
  await appendBinary(sessionId, "audio/input.pcm", data);
  await appendJsonl(sessionId, "audio/audio-events.jsonl", {
    sequence,
    bytes: data.byteLength,
    format: "pcm16le",
    channels: 1,
    sampleRate: appConfig.qwen.sampleRate,
    forwarded,
    at: now()
  });
};

const normalizeTranscript = (raw: Record<string, unknown>, sessionId: string): TranscriptEvent | null => {
  if (raw.type === "conversation.item.input_audio_transcription.text") {
    return {
      id: id("partial"),
      type: "transcript.partial",
      sessionId,
      text: `${raw.text || ""}${raw.stash || ""}`,
      emotion: (raw.emotion as ChillEmotion) || "unknown",
      providerEventId: raw.event_id as string | undefined,
      at: now()
    };
  }
  if (raw.type === "conversation.item.input_audio_transcription.completed") {
    return {
      id: id("final"),
      type: "transcript.final",
      sessionId,
      text: String(raw.transcript || ""),
      emotion: (raw.emotion as ChillEmotion) || "unknown",
      providerEventId: raw.event_id as string | undefined,
      at: now()
    };
  }
  return null;
};

const attachMockAsr = (client: WebSocket, sessionId: string) => {
  let audioSequence = 0;
  const script: Array<{ text: string; emotion: ChillEmotion; delay: number }> = [
    { text: "先把作业拿出来，我们一起看。", emotion: "neutral", delay: 900 },
    { text: "别急，慢慢说。", emotion: "neutral", delay: 2400 },
    { text: "我刚才声音有点大，我们停一下。", emotion: "angry", delay: 4100 }
  ];
  const timers = script.map((item, index) =>
    setTimeout(async () => {
      const partial: TranscriptEvent = {
        id: id("partial"),
        type: "transcript.partial",
        sessionId,
        text: item.text.slice(0, Math.max(4, Math.floor(item.text.length / 2))),
        emotion: item.emotion,
        at: now()
      };
      const final: TranscriptEvent = {
        ...partial,
        id: id("final"),
        type: "transcript.final",
        text: item.text,
        at: now()
      };
      send(client, partial);
      await appendJsonl(sessionId, "asr-events.jsonl", partial);
      setTimeout(async () => {
        send(client, final);
        await appendJsonl(sessionId, "asr-events.jsonl", final);
        if (index === script.length - 1) send(client, { type: "session.ready_for_finish", sessionId, at: now() });
      }, 350);
    }, item.delay)
  );
  client.on("message", (raw, isBinary) => {
    if (isBinary) {
      storeAudioChunk(sessionId, toBuffer(raw), ++audioSequence, false).catch(console.error);
      return;
    }
    if (parseClientEvent(raw).type === "client.finish") {
      timers.forEach(clearTimeout);
      send(client, { type: "session.finished", sessionId, mode: "mock", at: now() });
      setTimeout(() => client.close(1000, "Mock session finished"), 250);
    }
  });
  client.on("close", () => timers.forEach(clearTimeout));
};

export const attachAsrServer = (server: Server) => {
  const wss = new WebSocketServer({ server, path: "/ws/asr" });

  wss.on("connection", async (client: WebSocket, request: IncomingMessage) => {
    const params = new URL(request.url || "/ws/asr", "http://localhost").searchParams;
    const sessionId = params.get("sessionId") || id("session");
    await ensureSession(sessionId);
    await appendJsonl(sessionId, "session-events.jsonl", {
      type: "client.connected",
      remoteAddress: request.socket.remoteAddress,
      mode: appConfig.mockAsr || !appConfig.qwen.apiKey ? "mock" : "provider",
      at: now()
    });

    if (appConfig.mockAsr || !appConfig.qwen.apiKey) {
      send(client, { type: "connection", status: "mock", sessionId, detail: "Backend ASR mock mode", at: now() });
      attachMockAsr(client, sessionId);
      return;
    }

    let finishRequested = false;
    let finishSent = false;
    let sessionFinished = false;
    let sessionReady = false;
    let providerErrorSeen = false;
    let activitySeen = false;
    let finalTranscriptSeen = false;
    let audioSequence = 0;
    const pendingAudio: Buffer[] = [];
    let finishTimer: NodeJS.Timeout | undefined;
    const upstream = connectQwen();
    const lifecycleState = () => ({ finishRequested, sessionFinished, providerErrorSeen, activitySeen, finalTranscriptSeen });
    const logSession = (value: Record<string, unknown>) => appendJsonl(sessionId, "session-events.jsonl", { ...value, at: now() }).catch(console.error);
    const logAsr = (value: unknown) => appendJsonl(sessionId, "asr-events.jsonl", value).catch(console.error);
    const sendFinish = () => {
      if (finishSent || upstream.readyState !== WebSocket.OPEN) return;
      finishSent = true;
      const finish = qwenFinishEvent();
      upstream.send(JSON.stringify(finish));
      logSession({ type: "qwen.sent", eventType: finish.type, providerEventId: finish.event_id });
      finishTimer = setTimeout(() => {
        const outcome = qwenFinishTimeoutDecision(lifecycleState());
        logSession({ type: "qwen.finish_timeout", reason: outcome.reason });
        if (outcome.sendError) send(client, { type: "error", message: outcome.message, at: now() });
        send(client, {
          type: "session",
          state: outcome.sendError ? "error" : "stopped",
          sessionId,
          detail: outcome.reason,
          at: now()
        });
        upstream.close();
        client.close(outcome.closeCode, outcome.reason);
      }, finishDrainMs);
    };
    const flushPendingAudio = () => {
      if (!sessionReady || upstream.readyState !== WebSocket.OPEN) return;
      const queued = pendingAudio.splice(0);
      queued.forEach(chunk => upstream.send(JSON.stringify(toQwenAudioAppend(chunk))));
      if (queued.length) logSession({ type: "qwen.audio_flushed", chunks: queued.length });
      if (finishRequested) sendFinish();
    };
    send(client, { type: "connection", status: "connecting", sessionId, detail: "Connecting Qwen realtime ASR", at: now() });
    upstream.on("open", () => {
      const update = qwenSessionUpdate();
      upstream.send(JSON.stringify(update));
      send(client, { type: "connection", status: "connected", sessionId, detail: "Qwen realtime ASR connected", at: now() });
      logSession({ type: "qwen.open", model: appConfig.qwen.model });
      logSession({ type: "qwen.sent", eventType: update.type, providerEventId: update.event_id });
    });
    upstream.on("message", raw => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        send(client, { type: "error", message: "Qwen returned an unreadable event.", at: now() });
        return;
      }
      const event = normalizeAsrEvent(parsed);
      if (event.type === "error") providerErrorSeen = true;
      if (event.type === "session.updated") sessionReady = true;
      if (event.type === "input_audio_buffer.speech_started" || event.type === "conversation.item.input_audio_transcription.text") activitySeen = true;
      if (event.type === "conversation.item.input_audio_transcription.completed") {
        activitySeen = true;
        finalTranscriptSeen = true;
      }
      const transcript = normalizeTranscript(event, sessionId);
      const payload = transcript || event;
      send(client, payload);
      logAsr(payload);
      logSession({
        type: "qwen.event",
        eventType: event.type,
        providerEventId: event.providerEventId || event.event_id,
        emotion: event.emotion,
        transcriptChars: typeof event.transcript === "string" ? event.transcript.length : undefined,
        textChars: typeof event.text === "string" ? event.text.length : undefined,
        stashChars: typeof event.stash === "string" ? event.stash.length : undefined
      });
      flushPendingAudio();
      if (event.type === "session.finished") {
        sessionFinished = true;
        if (finishTimer) clearTimeout(finishTimer);
        upstream.close();
        client.close(1000, "Session finished");
      }
    });
    upstream.on("error", error => {
      providerErrorSeen = true;
      const payload = { type: "error", message: `Qwen realtime ASR failed: ${error.message}`, at: now() };
      send(client, payload);
      logAsr(payload);
      logSession({ type: "qwen.error", message: error.message });
    });
    upstream.on("close", (code, reason) => {
      const outcome = qwenCloseDecision(lifecycleState(), code);
      logSession({
        type: "qwen.close",
        code,
        reason: reason.toString(),
        outcome: outcome.reason,
        finishRequested,
        finishSent,
        sessionFinished,
        providerErrorSeen,
        activitySeen,
        finalTranscriptSeen
      });
      if (finishTimer) clearTimeout(finishTimer);
      if (outcome.sendError) send(client, { type: "error", message: outcome.message, at: now() });
      if (finishRequested || outcome.sendError || providerErrorSeen) {
        send(client, {
          type: "session",
          state: outcome.sendError ? "error" : "stopped",
          sessionId,
          detail: outcome.reason,
          at: now()
        });
        client.close(outcome.closeCode, outcome.reason);
      }
    });

    client.on("message", (data, isBinary) => {
      if (isBinary) {
        const chunk = toBuffer(data);
        const forwarded = upstream.readyState === WebSocket.OPEN && sessionReady && !finishRequested;
        storeAudioChunk(sessionId, chunk, ++audioSequence, forwarded).catch(console.error);
        if (forwarded) upstream.send(JSON.stringify(toQwenAudioAppend(chunk)));
        else if (!finishSent && pendingAudio.length < 50 && (upstream.readyState === WebSocket.CONNECTING || upstream.readyState === WebSocket.OPEN)) pendingAudio.push(chunk);
        return;
      }
      const event = parseClientEvent(data);
      if (event.type === "client.finish" && !finishRequested) {
        finishRequested = true;
        logSession({ type: "client.finish", pendingAudio: pendingAudio.length, sessionReady });
        flushPendingAudio();
        if (sessionReady) sendFinish();
      }
    });
    client.on("close", () => {
      if (!sessionFinished && !finishRequested) finishRequested = true;
      if (!sessionFinished) sendFinish();
      if (finishTimer) clearTimeout(finishTimer);
      setTimeout(() => upstream.close(), sessionFinished || providerErrorSeen ? 0 : 2500);
    });
  });
};
