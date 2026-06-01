# Handoff For Next Agent

Last updated: 2026-06-02.

## Role And Process

The current operator role is CORE. Keep product decisions and task state in docs, delegate code work to DEVELOPER/LIGHT/VALIDATOR agents, and avoid broad UI rewrites unless the user explicitly asks for them.

Use `docs/tasks.md` as the primary progress tracker. It was refreshed at commit `0f928dc`.

## Current State

Chill is in a web-first real-provider tuning loop.

Working:

- Expo web app runs locally and captures microphone audio.
- Audio is converted to PCM16 mono 16 kHz and streamed to the Node backend.
- Backend proxies to Qwen realtime ASR when `.env` provider keys are present.
- Backend calls DeepSeek `deepseek-v4-flash` through the server only; no provider keys are exposed to the app/browser.
- Session debug artifacts are stored under `apps/backend/.data/sessions/<sessionId>/`.
- Fullscreen alerts are shown when the LLM returns `alert: true`.
- Stop/resume has client-side settlement protection.

Not validated yet:

- Android physical-device recording.
- Android foreground-service notification lifecycle.
- Screen-off/background recording.
- Android external-storage debug files under `/sdcard/Android/data/<package>/files`.
- SFX/haptic tuning.

## Current Runtime

As of the last relaunch:

- Backend: `http://127.0.0.1:3000`
- Web: `http://localhost:8082`
- Backend health reported provider mode enabled with Qwen and DeepSeek.

If restarting:

```sh
npm run dev:backend
npm run dev -w @chill/mobile -- --port 8082
```

For Android LAN testing later, backend must bind beyond loopback and the app must use the computer LAN IP:

```env
HOST=0.0.0.0
EXPO_PUBLIC_BACKEND_URL=http://<computer-lan-ip>:3000
```

## Current LLM Contract

DeepSeek is called only after final ASR utterances that pass the trigger gate.

Trigger gate:

- Call DeepSeek only for non-empty final transcripts whose Qwen emotion is one of:
  - `sad`
  - `angry`
  - `fearful`
  - `disgusted`
- Skip:
  - `neutral`
  - `happy`
  - `surprised`
  - `unknown`
  - empty/whitespace finals

Current `/decision` payload:

```json
{
  "sessionId": "session_...",
  "latest": "latest final utterance",
  "context": "prior final utterances joined by newlines",
  "sessionStartedAt": "ISO timestamp"
}
```

Context policy:

- `latest` is not duplicated inside `context`.
- Context uses prior final utterances only.
- Newest prior utterances are added whole.
- Cap is `decisionContextWeightedCharLimit = 200`.
- Basic ASCII counts as `1/3`; non-ASCII counts as `1`.
- No utterance is cut mid-string.

DeepSeek output schema:

```json
{
  "alert": true,
  "level": "none | soft | urgent",
  "message": "string | null"
}
```

`reason` was removed from the normalized app/backend contract at commit `05ae262`.

## Current Prompt

The prompt was last updated at commit `7d82f6f` to focus on `latest`.

```text
你是 Chill 的实时家庭对话提醒引擎。输入是正在进行的家庭对话转写，主要是父母对孩子说话。目标是在语气、措辞或互动方式升级到伤害之前，温和打断升级。

只输出 JSON，不要 Markdown，不要解释。输出 schema 必须正好使用这些字段：
{"alert": boolean, "level": "none" | "soft" | "urgent", "message": string | null}

规则：
- alert=false 表示无需打断，level 必须是 "none"，message 必须是 null。
- alert=true 表示现在应该全屏提醒父母停一下；level 用 "soft" 或 "urgent"。
- 主要判断 latest 这一句是否需要现在提醒；context 只用于理解指代、语气延续或歧义。
- 不要因为 context 里之前出现过糟糕内容，就对一个本身无害或缓和的 latest 触发提醒。
- message 必须是你生成的简短中文提醒，不要限制在固定短语里，语气温和、非评判，尽量 6-14 个汉字。
- harsh insult、羞辱、威胁、粗口、持续压迫或明显打断孩子时提醒。即使没有高声，也要关注词义和互动压力。
- 低延迟优先，按 latest 和必要上下文做判断，不要长篇推理。

示例：
用户输入 {"latest":"我们先把书包放好，等下再一起看作业。","context":"今天学校怎么样？"}
输出 {"alert":false,"level":"none","message":null}

用户输入 {"latest":"好，我们先休息两分钟。","context":"你怎么这么笨，这么简单都不会？"}
输出 {"alert":false,"level":"none","message":null}

用户输入 {"latest":"你怎么这么笨，这么简单都不会？","context":"我不会这题。"}
输出 {"alert":true,"level":"urgent","message":"先停一下，别伤人。"}

用户输入 {"latest":"快点快点，别解释了，马上给我写完。","context":"我想说一下我的想法。"}
输出 {"alert":true,"level":"soft","message":"慢一点，听他说完。"}
```

## Debug Artifacts

Relevant session files:

- `asr-events.jsonl`: Qwen transcript/emotion events.
- `decision-requests.jsonl`: sanitized DeepSeek request payload/messages.
- `decision-raw-responses.jsonl`: raw provider status/content/latency.
- `decisions.jsonl`: normalized `{ alert, level, message }` decisions.
- `alerts.jsonl`: emitted alert events.
- `audio/input.pcm`: captured raw PCM audio stream.

Do not commit `apps/backend/.data/` artifacts.

There is an untracked `docs/debug/` directory with local debug reports. Treat it as user/local evidence unless explicitly asked to commit it.

## UI/Product Direction

Current user direction:

- Main monitor should feel like an app screen, not a debug console.
- Avoid broad redesigns unless requested.
- Keep provider/debug details in Settings.
- Keep transcript as a quiet continuous flow, not event cards.
- Alerts should be fullscreen.
- Calendar must look like a calendar.
- Do small, targeted UI corrections based on actual web use.

Important: The user rejected an over-broad UI/layout change in commit `e623316`; commit `4986aaf` reverted the UI overreach while keeping the LLM simplification.

## Next Useful Tasks

1. Retest the current prompt/context gate with real web speech.
2. Inspect the newest session logs, especially `decision-requests.jsonl`, `decision-raw-responses.jsonl`, and `decisions.jsonl`.
3. Decide whether the current emotion-only trigger is too strict. Open question: if Qwen marks harmful text as `neutral`, should local keyword heuristics still call the LLM?
4. Tune monitor/calendar UI only in small increments requested by the user.
5. Once web behavior is acceptable, start Android custom dev build validation.

## Recent Commits

- `0f928dc docs: refresh current progress`
- `7d82f6f Focus decision prompt on latest utterance`
- `05ae262 Remove reason from decision contract`
- `66ff7f8 Gate LLM decisions by ASR emotion`
- `4986aaf fix: revert overextended ui changes`
- `e623316 Simplify alert decision contract`
- `02be289 Fix stop resume settlement and monitor layout`
- `2e3d6da fix: make monitor alert first class`

## Worktree Notes

At handoff time, known unrelated/uncommitted items were:

- `apps/mobile/expo-env.d.ts` modified by Expo tooling.
- `apps/mobile/.gitignore` untracked, generated by Expo tooling.
- `docs/debug/` untracked local debug reports.

Do not stage these unless the user explicitly asks.
