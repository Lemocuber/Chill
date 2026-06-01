import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDecisionContext, decisionContextWeightedCharLimit, decisionContextWeightedLength } from "@chill/shared";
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

  it("instructs the LLM to judge latest before context", () => {
    const system = decisionMessagesForTest(input)[0].content;

    assert.match(system, /主要判断 latest/);
    assert.match(system, /context 只用于理解/);
    assert.match(system, /不要因为 context 里之前出现过糟糕内容/);
  });
});

describe("decision context weighting", () => {
  it("uses 200 weighted chars with basic ASCII counted as one third", () => {
    assert.equal(decisionContextWeightedCharLimit, 200);
    assert.equal(decisionContextWeightedLength("abc123"), 2);
    assert.equal(decisionContextWeightedLength("你好a"), 2 + 1 / 3);
  });

  it("keeps whole prior utterances and excludes latest from legacy transcript arrays", () => {
    const ascii = "a".repeat(300);
    const context = buildDecisionContext(["之前一句", ascii, "最新一句"], "最新一句");

    assert.equal(context, `之前一句\n${ascii}`);
    assert.equal(context.includes("最新一句"), false);
    assert.ok(decisionContextWeightedLength(context) < decisionContextWeightedCharLimit);
  });

  it("does not include an older utterance when adding it would exceed the weighted cap", () => {
    const included = "a".repeat(300);
    const excluded = "你".repeat(101);
    const context = buildDecisionContext([excluded, included]);

    assert.equal(context, included);
    assert.equal(context.includes(excluded), false);
  });
});
