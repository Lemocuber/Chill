import type { IncomingMessage, Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { ChillEmotion, TranscriptEvent } from "@chill/shared";
import { appConfig } from "./config.js";
import { appendJsonl, ensureSession } from "./storage.js";
import { connectQwen, normalizeAsrEvent, qwenSessionUpdate, toQwenAudioAppend } from "./qwenProxy.js";

const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

const send = (ws: WebSocket, value: unknown) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value));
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
      at: new Date().toISOString()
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
      at: new Date().toISOString()
    };
  }
  return null;
};

const attachMockAsr = (client: WebSocket, sessionId: string) => {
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
        at: new Date().toISOString()
      };
      const final: TranscriptEvent = {
        ...partial,
        id: id("final"),
        type: "transcript.final",
        text: item.text,
        at: new Date().toISOString()
      };
      send(client, partial);
      await appendJsonl(sessionId, "asr-events.jsonl", partial);
      setTimeout(async () => {
        send(client, final);
        await appendJsonl(sessionId, "asr-events.jsonl", final);
        if (index === script.length - 1) send(client, { type: "session.ready_for_finish", sessionId, at: new Date().toISOString() });
      }, 350);
    }, item.delay)
  );
  client.on("close", () => timers.forEach(clearTimeout));
};

export const attachAsrServer = (server: Server) => {
  const wss = new WebSocketServer({ server, path: "/ws/asr" });

  wss.on("connection", async (client: WebSocket, request: IncomingMessage) => {
    const params = new URL(request.url || "/ws/asr", "http://localhost").searchParams;
    const sessionId = params.get("sessionId") || id("session");
    await ensureSession(sessionId);
    send(client, { type: "connection", status: appConfig.mockAsr ? "mock" : "connected", sessionId, at: new Date().toISOString() });

    if (appConfig.mockAsr || !appConfig.qwen.apiKey) {
      attachMockAsr(client, sessionId);
      client.on("message", raw => {
        if (!Buffer.isBuffer(raw)) return;
        appendJsonl(sessionId, "audio/audio-events.jsonl", { bytes: raw.byteLength, at: new Date().toISOString() }).catch(console.error);
      });
      return;
    }

    let finishRequested = false;
    const upstream = connectQwen();
    upstream.on("open", () => upstream.send(JSON.stringify(qwenSessionUpdate())));
    upstream.on("message", raw => {
      const event = normalizeAsrEvent(JSON.parse(raw.toString()));
      const transcript = normalizeTranscript(event, sessionId);
      const payload = transcript || event;
      send(client, payload);
      appendJsonl(sessionId, "asr-events.jsonl", payload).catch(console.error);
      if (event.type === "session.finished") {
        upstream.close();
        client.close(1000, "Session finished");
      }
    });
    upstream.on("error", error => send(client, { type: "error", message: error.message, at: new Date().toISOString() }));

    client.on("message", (data, isBinary) => {
      if (isBinary && upstream.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify(toQwenAudioAppend(Buffer.from(data as Buffer))));
        return;
      }
      const event = JSON.parse(data.toString()) as { type?: string };
      if (event.type === "client.finish" && !finishRequested && upstream.readyState === WebSocket.OPEN) {
        finishRequested = true;
        upstream.send(JSON.stringify({ event_id: id("finish"), type: "session.finish" }));
      }
    });
    client.on("close", () => {
      if (!finishRequested && upstream.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify({ event_id: id("finish"), type: "session.finish" }));
      }
      setTimeout(() => upstream.close(), 2500);
    });
  });
};
