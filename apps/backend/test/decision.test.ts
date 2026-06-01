import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DecisionInput } from "@chill/shared";
import { decisionMessagesForTest, normalizeDecisionForTest } from "../src/decision.ts";

const input: DecisionInput = {
  sessionId: "session_test",
  latest: "你怎么这么笨，这么简单都不会？",
  context: "我不会这题。",
  sessionStartedAt: new Date(0).toISOString()
};

describe("decision normalization", () => {
  it("normalizes the minimal alert schema and ignores legacy reason fields", () => {
    const decision = normalizeDecisionForTest(input, {
      alert: true,
      level: "urgent",
      message: "先停一下，别伤人。",
      reason: "harsh_insult"
    }, Date.now());

    assert.equal(decision.alert, true);
    assert.equal(decision.level, "urgent");
    assert.equal(decision.message, "先停一下，别伤人。");
    assert.equal("reason" in decision, false);
  });

  it("forces message null and level none when alert is false", () => {
    const decision = normalizeDecisionForTest(input, {
      alert: false,
      level: "urgent",
      message: "先停一下。",
      reason: "neutral_family_talk"
    }, Date.now());

    assert.equal(decision.alert, false);
    assert.equal(decision.level, "none");
    assert.equal(decision.message, null);
  });

  it("coerces legacy classifier fields without returning cooldown/null suppression", () => {
    const decision = normalizeDecisionForTest(input, {
      shouldAlert: true,
      risk: "high",
      nudge: "慢一点，听他说完。",
      reasonCode: "pressure"
    }, Date.now());

    assert.equal(decision.alert, true);
    assert.equal(decision.level, "urgent");
    assert.equal(decision.message, "慢一点，听他说完。");
    assert.equal("reason" in decision, false);
  });

  it("sends only latest and string context to the LLM user payload", () => {
    const user = decisionMessagesForTest(input)[1];
    const payload = JSON.parse(user.content);

    assert.deepEqual(payload, {
      latest: "你怎么这么笨，这么简单都不会？",
      context: "我不会这题。"
    });
    assert.equal("recentContext" in payload, false);
    assert.equal("qwenEmotion" in payload, false);
    assert.equal("latencyBudgetMs" in payload, false);
  });

  it("asks the LLM for only alert, level, and message", () => {
    const system = decisionMessagesForTest(input)[0].content;

    assert.match(system, /\{"alert": boolean, "level": "none" \| "soft" \| "urgent", "message": string \| null\}/);
    assert.doesNotMatch(system, /"reason"/);
  });
});
