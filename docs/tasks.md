# Implementation Tasks

## Phase 0: Repo And Decisions

- [ ] Confirm package name, Android app id, and local LAN testing device list.
- [ ] Choose Expo SDK version and confirm `expo-audio` support for the target workflow; do not use deprecated `expo-av`.
- [ ] Document exact Android permissions and foreground-service requirements.
- [ ] Decide session id and debug file naming format.
- [ ] Define the first classifier JSON schema.
- [ ] Confirm DeepSeek request parameters for `deepseek-v4-flash` with thinking disabled.

## Phase 1: App Scaffold

- [ ] Create the React Native + Expo project structure.
- [ ] Add Android custom dev build configuration.
- [ ] Add `expo-audio` recording dependencies.
- [ ] Add foreground-service/native module strategy needed for Android microphone persistence.
- [ ] Add environment config for the LAN proxy URL.
- [ ] Add basic Chinese UI for connection state, recording state, transcript, and latest nudge.

## Phase 2: Local Node Proxy

- [ ] Create a local Node WebSocket proxy.
- [ ] Load provider secrets from `.env`.
- [ ] Connect app/web clients to Qwen realtime ASR without exposing API keys.
- [ ] Send Qwen `session.update` with text output, PCM input, 16 kHz sample rate, and server VAD.
- [ ] Forward binary PCM chunks as Qwen `input_audio_buffer.append` events.
- [ ] Normalize Qwen partial, final, emotion, error, and session-finished events.
- [ ] Implement graceful Stop with `session.finish` and final event drain.
- [ ] Add redacted logging for session lifecycle and provider errors.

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

- [ ] Build transcript context assembly from final ASR events.
- [ ] Add Qwen emotion labels to classifier input.
- [ ] Call DeepSeek `deepseek-v4-flash` through the proxy or backend boundary.
- [ ] Disable thinking for low-latency classification.
- [ ] Parse structured risk and nudge output.
- [ ] Add local cooldown and low-confidence suppression.
- [ ] Trigger short neutral Chinese nudges, soft SFX, haptic, and display.
- [ ] Store classifier inputs, outputs, and alert events as JSONL.

## Phase 6: Web Harness

- [ ] Build foreground browser UI for microphone capture, transcript display, and nudge display.
- [ ] Use the same Node proxy boundary as the app.
- [ ] Validate ASR audio formatting and provider event handling.
- [ ] Validate classifier prompt and response parsing.
- [ ] Label web results as foreground-only and not Android background proof.

## Phase 7: Validation

- [ ] Validate local LAN connectivity from Android device to Node proxy.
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

## Open Questions

- Which Android package name should be used for inspectable storage paths?
- Which physical Android devices and OS versions are required for the first validation pass?
- Should audio retention be always-on in MVP, or gated behind a developer toggle visible in app settings?
- Should decision classification run in the Node proxy or a separate backend module during MVP?
- What exact alert cooldown window should be used for first testing?
- What SFX and haptic intensity are acceptable for a gentle nudge?
- What is the minimum acceptable ASR-to-alert latency on device?
