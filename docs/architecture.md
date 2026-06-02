# Architecture

Chill should be built as a React Native + Expo app with a local Node backend proxy. Android background-ish recording requires a custom Expo dev build with native foreground-service support; Expo Go is only suitable for early foreground UI work.

## Components

- Mobile app: React Native + Expo UI, microphone capture, foreground-service lifecycle, local storage, alert presentation, and device validation.
- Audio capture: `expo-audio`, preferably `useAudioStream()` for live PCM buffers; do not use deprecated `expo-av`.
- Recording fallback: chunked `useAudioRecorder()` only if live background streaming fails on the target device.
- Android foreground service: persistent notification, user-started recording, lifecycle control, and stop action.
- Local Node proxy: LAN WebSocket endpoint for app and web clients; provider API keys loaded from `.env`.
- Qwen ASR provider: DashScope Qwen realtime ASR over server-side WebSocket, hidden behind the proxy.
- Decision provider: DeepSeek through the OpenAI-compatible API at `https://api.deepseek.com`, using `deepseek-v4-flash` for low-latency classification.
- Web harness: foreground browser UI for ASR, prompt, and decision-loop testing only.

## Runtime Flow

1. App starts a recording session from a visible user action.
2. Android foreground service starts and posts the persistent notification.
3. `expo-audio` captures microphone audio.
4. App normalizes audio to PCM16 mono 16 kHz in about 100 ms chunks.
5. App sends chunks to the local Node proxy over LAN WebSocket.
6. Proxy forwards audio to Qwen realtime ASR using `input_audio_buffer.append`.
7. Qwen server-side VAD emits partial transcripts, final transcripts, and built-in emotion labels.
8. Proxy forwards normalized ASR events to the app.
9. App stores raw audio, ASR events, timestamps, and session state for debug.
10. Decision logic evaluates the latest final transcript, bounded prior context, and Qwen emotion.
11. If the decision result has `alert: true`, the app triggers display, soft SFX, and haptic feedback.
12. Stop sends `session.finish`, waits for final ASR events, persists final logs, then tears down recording and sockets.

## ASR Pipeline

- Use the existing Qwen ASR handoff as the provider contract.
- Send no DashScope credentials to the mobile app or browser.
- Use server-side VAD for utterance boundaries.
- Expected audio shape: PCM16 little-endian, mono, 16 kHz, about 100 ms per chunk.
- At 16 kHz, 100 ms is 1,600 samples or 3,200 bytes.
- Display partial transcript as `text + stash`.
- Store final transcript from `transcript`.
- Treat Qwen `emotion` as provider metadata, not as a complete product decision.
- On Stop, finish the upstream session before closing sockets to avoid losing final transcript or emotion events.

## Decision Pipeline

- MVP decision input:
  - Latest non-empty final transcript as `latest`.
  - Prior final transcripts concatenated into `context`.
- The app only calls `/decision` for conservative negative Qwen emotion labels: `sad`, `angry`, `fearful`, `disgusted`.
- `neutral`, `happy`, `surprised`, `unknown`, and empty final transcripts are skipped before any DeepSeek call. `surprised` is treated as neutral/mixed until product validation changes the configured set.
- Prior context is capped by weighted length with `decisionContextWeightedCharLimit = 200`; non-ASCII/CJK/full-width characters count as 1, basic ASCII counts as 1/3, and utterances are added newest-first until adding the next whole utterance would exceed the cap, so no utterance is cut mid-string.
- The latest utterance is excluded from `context`; the prompt tells DeepSeek to primarily judge `latest`, with `context` only for ambiguity, reference, or tone continuity.
- Use `deepseek-v4-flash` via the OpenAI-compatible DeepSeek endpoint.
- The system prompt describes an ongoing family conversation, mainly parent-to-child, and asks for gentle interruption before harm.
- The system prompt explicitly says not to alert on a harmless or de-escalating latest utterance solely because prior context was bad.
- Use few-shot examples covering neutral family talk, harsh insults/profanity, and pressure/interruption.
- Disable thinking for low-latency alert decisions unless tests show accuracy requires it.
- Return only JSON using the minimal decision contract: `alert: boolean`, `level: "none" | "soft" | "urgent"`, `message: string | null`.
- Allow the model to generate short Chinese alert text; do not constrain output to a fixed nudge enum.
- DeepSeek request schema:
  - `messages[0]`: system prompt with decision rules and examples.
  - `messages[1]`: user JSON string shaped exactly as `{"latest":"...","context":"..."}`.
  - Request body also sets `response_format: {"type":"json_object"}`, `thinking: {"type":"disabled"}`, `max_tokens: 140`, and `stream: false`.
- The LLM prompt payload must not include Qwen emotion labels, latency budget, or an array of recent transcript pieces. Emotion is only used as the client-side trigger gate.
- Keep sanitized request messages and raw provider content/status/latency in debug storage:
  - `decision-requests.jsonl`
  - `decision-raw-responses.jsonl`
  - `decision-inputs.jsonl`
  - `decisions.jsonl`
- Use deterministic local guardrails around the model result:
  - Parse JSON and coerce legacy/provider-shaped fields into the minimal schema.
  - Tolerate legacy `reason`/`reasonCode` fields in raw responses, but do not persist them in normalized decisions or alerts.
  - Clamp invalid levels.
  - Force `message: null` and `level: "none"` when `alert` is false.
  - Suppress empty or non-negative ASR finals before spending a decision call.
  - Prefer no alert over a harsh or diagnostic message.

## Android Recording Constraints

- Android background-ish MVP means the user enters the app, taps Start, then recording can continue with a visible notification.
- Recording must not start silently in the background.
- Use a foreground service for microphone recording beyond the foreground UI.
- The notification should show active recording state and provide a clear stop path if feasible.
- Test on real Android hardware because emulator and web behavior do not prove background reliability.
- Validate behavior with screen off, app backgrounded, notification visible, network interruption, and battery saver conditions.
- Expect OEM-specific restrictions; document exact device model, OS version, and battery settings during tests.

## Web Limits

- Web is a foreground test harness only.
- Browser microphone capture can validate ASR formatting, LAN proxy behavior, transcript display, and decision prompts.
- Web cannot validate Android foreground services, persistent notification behavior, app process survival, or real mobile background microphone policies.
- Web must also connect through the Node proxy so provider secrets remain server-side.

## Storage Approach

- Default Android debug path should be app external files under `/sdcard/Android/data/<package>/files`.
- Organize by session id and timestamp.
- Suggested layout:
  - `sessions/<sessionId>/audio/`
  - `sessions/<sessionId>/asr-events.jsonl`
  - `sessions/<sessionId>/decision-requests.jsonl`
  - `sessions/<sessionId>/decision-raw-responses.jsonl`
  - `sessions/<sessionId>/decision-inputs.jsonl`
  - `sessions/<sessionId>/decisions.jsonl`
  - `sessions/<sessionId>/alerts.jsonl`
  - `sessions/<sessionId>/session.json`
- Use JSONL for streaming events so partial sessions remain inspectable after crashes.
- Keep secrets out of files and logs.
- Add retention controls before any broader user testing.

## Provider Boundaries

- Mobile app and web client only know the LAN proxy URL.
- The mobile app reads the default proxy URL from `EXPO_PUBLIC_BACKEND_URL` / Expo app config and can persist a Settings override for Android device testing.
- Node proxy owns provider credentials, endpoint selection, and provider-specific event translation.
- `.env` stores `DASHSCOPE_API_KEY`, DeepSeek API key, selected Qwen region, and local port settings.
- Proxy logs must redact API keys and avoid large raw audio dumps.
- Production deployment later needs app authentication, rate limiting, transport security, and a data-retention policy.
