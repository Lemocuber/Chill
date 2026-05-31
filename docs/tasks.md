# Implementation Tasks

## Phase 0: Repo And Decisions

- [x] Confirm package name and Android app id: `dev.lemoc.chill`.
- [x] Choose Expo SDK baseline: Expo 56 with `expo-audio`; `expo-av` is not used.
- [x] Document initial Android permissions in `apps/mobile/app.json`.
- [x] Decide session id and debug file naming format: `session_<timestamp>_<hex>` with JSONL files under `sessions/<sessionId>/`.
- [x] Define the first classifier JSON schema in the backend decision boundary.
- [x] Confirm DeepSeek request parameters for `deepseek-v4-flash` with `thinking: { "type": "disabled" }`.

## Phase 1: App Scaffold

- [x] Create the React Native + Expo project structure.
- [x] Add Android custom dev build configuration through Expo app config.
- [x] Add `expo-audio` recording dependency.
- [ ] Add foreground-service/native module strategy needed for Android microphone persistence.
- [x] Add environment config and docs for LAN proxy URL testing with Android phones.
- [x] Add basic Chinese UI for connection state, recording state, transcript, and latest nudge.

## Phase 2: Local Node Proxy

- [x] Create a local Node WebSocket proxy boundary.
- [x] Load provider secrets from `.env`.
- [x] Connect app/web clients to a Qwen-ready ASR boundary without exposing API keys.
- [x] Send Qwen `session.update` with text output, PCM input, 16 kHz sample rate, and server VAD.
- [x] Forward binary PCM chunks as Qwen `input_audio_buffer.append` events.
- [x] Normalize Qwen partial/final transcript events into app events.
- [x] Implement Stop by sending `session.finish` and delaying close for final events.
- [x] Add redacted lifecycle logging and JSONL debug storage.

## Phase 3: Audio Capture

- [ ] Implement foreground recording with `useAudioStream()`.
- [ ] Convert or verify PCM16 mono 16 kHz chunk output.
- [ ] Send about 100 ms chunks to the proxy.
- [ ] Add chunk timing and dropped-frame debug counters.
- [ ] Store audio chunks under the session debug directory.
- [ ] Test fallback design with chunked `useAudioRecorder()` if streaming fails in background.

## Phase 4: Android Foreground Service

- [ ] Request microphone and notification permissions from a visible user action.
- [ ] Start a foreground service when recording begins.
- [ ] Show persistent notification with active recording state.
- [ ] Add a stop path from app UI and, if feasible, notification action.
- [ ] Keep recording alive when app is backgrounded after Start.
- [ ] Stop recording and remove notification reliably.
- [ ] Log foreground-service lifecycle transitions.

## Phase 5: Decision And Alerting

- [x] Build transcript context assembly from final ASR events.
- [x] Add Qwen emotion labels to classifier input.
- [x] Call DeepSeek `deepseek-v4-flash` through the backend boundary when configured.
- [x] Disable thinking for low-latency classification.
- [x] Parse structured risk and nudge output.
- [x] Enforce backend alert cooldown for repeated non-none decisions.
- [x] Store emitted and suppressed alert/nudge events as session JSONL.
- [ ] Add full low-confidence suppression and cooldown persistence across backend restarts.
- [x] Trigger short neutral Chinese nudges in the UI display.
- [x] Store classifier inputs and outputs as JSONL.

## Phase 6: Web Harness

- [x] Build foreground browser UI for transcript display and nudge display.
- [ ] Use the same Node proxy boundary as the app.
- [x] Use the same Node proxy boundary as the app.
- [ ] Validate ASR audio formatting and provider event handling with real microphone capture.
- [x] Validate classifier prompt and response parsing in mock mode.
- [x] Label web results as foreground-only and not Android background proof.

## Phase 7: Validation

- [ ] Validate local LAN connectivity from Android device to Node proxy with `HOST=0.0.0.0` and `EXPO_PUBLIC_BACKEND_URL=http://<computer-lan-ip>:3000`.
- [ ] Validate Qwen ASR partial and final transcript handling with Mandarin speech.
- [ ] Validate Qwen emotion capture and storage.
- [ ] Validate Stop drains final ASR events before socket close.
- [ ] Validate debug files are created under `/sdcard/Android/data/<package>/files`.
- [ ] Validate app backgrounded with notification visible.
- [ ] Validate screen off while recording.
- [ ] Validate battery saver or OEM battery restrictions behavior.
- [ ] Validate network interruption and proxy restart behavior.
- [ ] Validate alert cooldown prevents repeated nudges.
- [ ] Validate no provider key appears in app bundle, browser source, logs, or debug files.
- [ ] Record device model, Android version, Expo build type, and observed failures for each run.

## Current Android Status

- LAN-ready mock/backend testing is unblocked when the backend binds to `0.0.0.0` and the mobile app points at the computer LAN IP.
- Android native microphone streaming, foreground service persistence, PCM chunking, screen-off behavior, and debug audio files under app storage remain deferred validation work.

## Open Questions

- Which physical Android devices and OS versions are required for the first validation pass?
- Should audio retention move behind a developer toggle after MVP debugging?
- What SFX and haptic intensity are acceptable for a gentle nudge?
- What exact native foreground-service implementation should be added for Android microphone persistence?
