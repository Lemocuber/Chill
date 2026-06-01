# Product Definition

Chill is a Chinese-language mobile app that helps smooth tense family conversations, mainly parent-to-child. The MVP listens during a user-started conversation, detects risky tone or wording, and gives the parent a gentle real-time nudge before the conversation escalates.

## MVP Scope

- Android real-device test app built with React Native and Expo.
- Custom Expo dev build for Android background-ish recording; Expo Go is not enough for the microphone foreground-service path.
- Local web build only for foreground UI, logic, and ASR proxy testing.
- User-started recording while the app is visible.
- Persistent Android notification keeps recording alive after the user leaves the app.
- Realtime ASR through a local Node proxy on the same LAN.
- Short neutral Chinese alerts using full-screen soft display, sound, and haptic cues.
- Debug-first local retention of audio, transcripts, provider metadata, decision results, alerts, and timing data.

## Non-Goals

- iOS support.
- Production store release.
- Direct provider access from the mobile app or browser.
- Cloud account sync, multi-device history, or remote storage.
- Medical, legal, parenting, or therapy advice.
- Silent or covert recording.
- Fully reliable Android background recording across all vendors and battery policies.

## Primary User Flow

1. Parent opens the app.
2. Parent taps Start while the app is visible.
3. App asks for microphone and notification permissions if needed.
4. App starts recording, opens the LAN proxy connection, and shifts the main screen into an unmistakable monitoring surface.
5. Android foreground service shows a persistent recording notification.
6. Audio is streamed as PCM16 mono 16 kHz chunks to the local proxy.
7. ASR produces partial and final Chinese transcript events plus Qwen emotion labels.
8. Decision logic evaluates the transcript, emotion, and recent context with a minimal `alert`, `level`, `message`, `reason` contract.
9. On alert, the app takes over the screen with a gentle full-screen nudge such as:
   - "先停一下，换个说法。"
   - "语气放轻一点。"
   - "先听孩子说完。"
10. Parent taps Stop.
11. App finishes the ASR session, saves final debug artifacts, stops recording, and removes the notification.

## Data And Debug Retention

- Store everything during MVP debugging unless explicitly disabled in developer settings.
- Default storage target: app external files directory under `/sdcard/Android/data/<package>/files`.
- Keep artifacts inspectable with `adb` or Android file tools where device policy allows.
- Suggested retained artifacts:
  - Raw or chunked PCM audio.
  - ASR partial and final transcripts.
  - ASR emotion labels and provider event ids.
  - Decision model inputs, sanitized DeepSeek request messages, raw DeepSeek response content/status/latency, and normalized outputs.
  - Alert events, displayed prompt text, SFX/haptic state, and timestamps.
  - Network/session lifecycle logs without secrets.
- Never store API keys in app-readable debug files.
- Treat all conversation data as sensitive even during local-only testing.

## Language And UX Tone

- App UI and user-facing prompts should be Chinese-first.
- Nudges should be short, neutral, and non-judgmental.
- Avoid blame, diagnosis, or parenting instruction.
- Prefer "pause and soften" wording over "you are wrong" wording.
- Alerts should be noticeable but gentle: soft sound, light haptic, and a full-screen acknowledgeable display.
- Alert copy should be easy to read at a glance and should not require the user to stop the conversation to parse it.
- The monitor screen is monitoring-first: one purposeful listening control/surface, clear live state, and quiet transcript flow.
- Transcript text should append continuously inside a contained auto-scrolling region and must not be truncated with ellipses.
- The monitor target is a single app-like screen on desktop web and mobile-sized web; page scroll should not be the primary listening experience.
- Keep decorative and instructional copy minimal on the main screen; avoid explanatory paragraphs.
- Do not expose alert throttling or repeat-suppression as timers, technical state, or cooldown-style indicators in the user-facing monitor or alert.
- Detailed backend, provider, storage, and debug status belongs in Settings/Debug, not as an always-on field on the monitor.
- Calendar history keeps the month grid as the primary one-screen view; selected-day detail is a second-level overlay/drawer/popover interaction, not a full card below the calendar.
- Stop/resume must be reliable: Stop always leaves the monitor in idle/stopped after backend final, close, timeout, or error, and the next Start creates a fresh session.

## Risk Constraints

- The recording experience must be explicit and user-started.
- Android background behavior must use a foreground service and persistent notification.
- Web testing does not validate Android background recording.
- The app must degrade clearly when permissions, battery policy, network, or foreground service setup fails.
- Provider finish can be slow or incomplete; the client must bound the visible finishing state and show only a short non-blocking status when a finish timeout occurs.
- Classification can be wrong; alerts must be framed as suggestions, not judgments.
- Local LAN proxy is an MVP boundary, not a production security model.
- Provider APIs, model behavior, and Android OEM background policies can change and must be revalidated during implementation.
