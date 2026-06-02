# Implementation Tasks

## Current Progress Snapshot

Last updated: 2026-06-03.

We are currently in a **web-first real-provider tuning loop**. The local backend and Expo web app can run against real Qwen ASR and DeepSeek credentials. Recent work has focused on making the LLM decision boundary smaller and more inspectable, then tuning when it is called.

What is working now:

- Web microphone capture streams PCM16 mono 16 kHz chunks to the local backend.
- Backend proxies audio to Qwen realtime ASR when provider credentials are configured.
- Qwen partial/final transcripts and emotion labels are stored in session JSONL artifacts.
- DeepSeek is called only for non-empty final utterances whose Qwen emotion is negative: `sad`, `angry`, `fearful`, `disgusted`.
- DeepSeek receives `{ latest, context }`, where `context` is prior utterances only, concatenated and capped by weighted length.
- DeepSeek output schema is now only `{ alert, level, message }`.
- Fullscreen alerts are shown when the LLM returns `alert: true`.
- Raw sanitized DeepSeek request/response artifacts are logged for inspection.
- Stop/resume has client-side settlement protection so the monitor should not remain stuck in `收尾中`.

Current product direction:

- The monitor should feel like an app screen, not a debug console.
- Main monitor shows listening state, the quiet transcript flow, and fullscreen alerts.
- Provider/debug status belongs in Settings.
- Calendar must remain visually recognizable as a calendar.
- LLM should judge the latest utterance primarily; context is only for ambiguity and should not make harmless follow-up text alert by itself.

Immediate next work:

- Retest the latest prompt/context gate with real web speech and inspect the newest `decision-requests.jsonl`, `decision-raw-responses.jsonl`, and `decisions.jsonl`.
- Tune ASR-emotion gating if Qwen marks clearly harmful text as `neutral`.
- Continue small, targeted monitor/calendar UI fixes based on actual web use; avoid broad redesigns without explicit direction.
- After web behavior is acceptable, move to Android custom dev build validation for foreground-service recording.

Not done yet:

- Android physical-device recording validation.
- Android foreground-service notification lifecycle.
- GitHub-built Android APK installation and LAN backend validation on a physical device.
- Screen-off/background recording behavior.
- Android external-storage debug artifact validation under `/sdcard/Android/data/<package>/files`.
- SFX/haptic tuning.

## Phase 0: Repo And Decisions

- [x] Confirm package name and Android app id: `dev.lemoc.chill`.
- [x] Choose Expo SDK baseline: Expo 56 with `expo-audio`; `expo-av` is not used.
- [x] Document initial Android permissions in `apps/mobile/app.config.js`.
- [x] Decide session id and debug file naming format: `session_<timestamp>_<hex>` with JSONL files under `sessions/<sessionId>/`.
- [x] Define the simplified decision JSON schema in the backend decision boundary: `alert`, `level`, `message`.
- [x] Confirm DeepSeek request parameters for `deepseek-v4-flash` with `thinking: { "type": "disabled" }`.

## Phase 1: App Scaffold

- [x] Create the React Native + Expo project structure.
- [x] Add Android custom dev build configuration through Expo app config.
- [x] Add `expo-audio` recording dependency.
- [x] Add foreground-service/native module strategy needed for Android microphone persistence.
- [x] Add environment config and docs for LAN proxy URL testing with Android phones.
- [x] Add GitHub Actions Android APK workflow for arm64-only CI builds.
- [x] Add persisted Settings backend URL override for Android LAN testing.
- [x] Add Chinese UI for connection state, recording state, transcript, and latest nudge.
- [x] Decide main monitor UX: monitoring-first surface, minimal copy, no always-on provider/debug status field.

## Phase 2: Local Node Proxy

- [x] Create a local Node WebSocket proxy boundary.
- [x] Load provider secrets from `.env`.
- [x] Connect app/web clients to a Qwen-ready ASR boundary without exposing API keys.
- [x] Send Qwen `session.update` with text output, PCM input, 16 kHz sample rate, and server VAD.
- [x] Forward binary PCM chunks as Qwen `input_audio_buffer.append` events.
- [x] Normalize Qwen partial/final transcript events into app events.
- [x] Implement Stop by sending `session.finish` and delaying close for final events.
- [x] Bound Stop settlement in the client so backend close, final session event, timeout, or provider error cannot leave the monitor in `收尾中`.
- [x] Add redacted lifecycle logging and JSONL debug storage.

## Phase 3: Audio Capture

- [x] Implement foreground web recording and Android `expo-audio` AudioStream wiring.
- [x] Convert web/native capture to PCM16 mono 16 kHz chunk output.
- [x] Send about 100 ms chunks to the proxy.
- [ ] Add dropped-frame debug counters beyond backend chunk sequence/timing metadata.
- [x] Store audio chunks under the backend session debug directory.
- [ ] Test fallback design with chunked `useAudioRecorder()` if streaming fails in background.

## Phase 4: Android Foreground Service

- [x] Request microphone permission from the visible Start action.
- [ ] Request Android notification permission from the visible Start action.
- [ ] Start a foreground service when recording begins.
- [ ] Show persistent notification with active recording state.
- [ ] Add a stop path from app UI and, if feasible, notification action.
- [ ] Keep recording alive when app is backgrounded after Start.
- [ ] Stop recording and remove notification reliably.
- [ ] Log foreground-service lifecycle transitions.

## Phase 5: Decision And Alerting

- [x] Build transcript context assembly from final ASR events.
- [x] Gate decision calls to conservative negative Qwen emotion labels: `sad`, `angry`, `fearful`, `disgusted`.
- [x] Keep Qwen emotion out of the LLM prompt payload.
- [x] Call DeepSeek `deepseek-v4-flash` through the backend boundary when configured.
- [x] Disable thinking for low-latency classification.
- [x] Parse structured `alert`, `level`, and `message` output.
- [x] Remove hard cooldown suppression from the MVP decision path so alerting follows the model decision.
- [x] Store emitted alert events as session JSONL.
- [x] Store sanitized decision requests and raw provider responses as session JSONL.
- [x] Rewrite the DeepSeek prompt with few-shot examples for neutral talk, harsh insult/profanity, and pressure/interruption.
- [x] Add full empty-segment suppression before decision calls if Qwen produces noisy finals.
- [x] Cap prior context by weighted length (`decisionContextWeightedCharLimit = 200`; basic ASCII counts as 1/3, non-ASCII counts as 1) without cutting utterances mid-string.
- [x] Trigger short generated Chinese nudges in the UI display.
- [x] Present alerts as full-screen acknowledgeable nudges.
- [x] Keep repeat-alert throttling out of the visible monitor and alert experience.
- [x] Store decision inputs and outputs as JSONL.

## Phase 6: Web Harness

- [x] Build foreground browser UI for transcript display and nudge display.
- [x] Fit the main monitor into a single app-like screen on desktop web and mobile-sized web, with provider/debug details kept in Settings.
- [x] Use the same Node proxy boundary as the app.
- [x] Implement real web microphone capture to the same Node proxy boundary.
- [x] Validate ASR audio formatting and provider event handling with real Qwen credentials in web foreground testing.
- [x] Validate decision prompt and response parsing in provider mode with DeepSeek logs.
- [x] Label web results as foreground-only and not Android background proof.

## Phase 7: Validation

- [ ] Validate local LAN connectivity from Android device to Node proxy with `HOST=0.0.0.0` and the Settings backend URL set to `http://<computer-lan-ip>:3000`.
- [x] Validate Qwen ASR partial and final transcript handling with Mandarin speech in the web harness.
- [x] Validate Qwen emotion capture and storage in backend session artifacts.
- [x] Validate DeepSeek request/response debug artifacts contain transcript context and raw model content without API keys.
- [x] Validate Stop has client-side timeout/settlement protection and Resume/Start opens a fresh session in code/tests.
- [ ] Validate Stop drains final ASR events before socket close under repeated real-provider web sessions.
- [ ] Validate Stop settles to idle/stopped after backend final, close, timeout, and provider error during manual provider testing.
- [ ] Validate debug files are created under `/sdcard/Android/data/<package>/files`.
- [ ] Validate app backgrounded with notification visible.
- [ ] Validate screen off while recording.
- [ ] Validate battery saver or OEM battery restrictions behavior.
- [ ] Validate network interruption and proxy restart behavior.
- [ ] Validate no provider key appears in app bundle, browser source, logs, or debug files.
- [ ] Record device model, Android version, Expo build type, and observed failures for each run.

## Current Android Status

- LAN-ready mock/backend testing is unblocked when the backend binds to `0.0.0.0` and the mobile app points at the computer LAN IP.
- GitHub Actions can generate an arm64-only Android APK artifact through the manual `Android APK` workflow.
- Android Settings can persist a backend URL override, so LAN IP changes do not require rebuilding.
- Android native microphone streaming is wired through `expo-audio` AudioStream, but still needs custom dev build and physical-device validation.
- Foreground service persistence, notification permission flow, screen-off behavior, and debug audio files under Android app external storage remain deferred validation work.
- Web microphone capture is available for foreground provider testing without Android; backend debug artifacts include raw `audio/input.pcm` and JSONL events.
- Main monitor should stay focused on listening state and quiet transcript flow; backend/provider details live in the Debug tab.
- Visible `收尾中` is bounded by client timeout; timeout/error details should remain subtle and non-blocking rather than becoming the permanent main state.

## Open Questions

- Which physical Android devices and OS versions are required for the first validation pass?
- Should audio retention move behind a developer toggle after MVP debugging?
- What SFX and haptic intensity are acceptable for a gentle nudge?
- What exact native foreground-service implementation should be added for Android microphone persistence?
- Should neutral Qwen emotion ever be allowed to call the LLM when local keyword heuristics detect obvious abuse, or should the current emotion-only gate stay strict?
