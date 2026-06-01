import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { qwenCloseDecision, qwenFinishTimeoutDecision, type QwenLifecycleSnapshot } from "../src/qwenProxy.ts";

const base: QwenLifecycleSnapshot = {
  finishRequested: false,
  sessionFinished: false,
  providerErrorSeen: false,
  activitySeen: false,
  finalTranscriptSeen: false
};

describe("Qwen realtime lifecycle decisions", () => {
  it("does not send a fatal error when Qwen closes after stop and a final transcript arrived", () => {
    const decision = qwenCloseDecision({ ...base, finishRequested: true, activitySeen: true, finalTranscriptSeen: true }, 1006);

    assert.equal(decision.sendError, false);
    assert.equal(decision.closeCode, 1000);
    assert.equal(decision.reason, "finished_after_final_transcript");
  });

  it("does not duplicate provider errors on the following close", () => {
    const decision = qwenCloseDecision({ ...base, providerErrorSeen: true }, 1006);

    assert.equal(decision.sendError, false);
    assert.equal(decision.closeCode, 1011);
    assert.equal(decision.reason, "provider_error_reported");
  });

  it("still reports a stop close that loses an active utterance before a final transcript", () => {
    const decision = qwenCloseDecision({ ...base, finishRequested: true, activitySeen: true }, 1006);

    assert.equal(decision.sendError, true);
    assert.match(decision.message || "", /final transcript/);
  });

  it("allows stop timeout after silence without surfacing a provider error", () => {
    const decision = qwenFinishTimeoutDecision({ ...base, finishRequested: true });

    assert.equal(decision.sendError, false);
    assert.equal(decision.reason, "timeout_without_speech");
  });

  it("marks stop timeout during active speech as a bounded provider finish failure", () => {
    const decision = qwenFinishTimeoutDecision({ ...base, finishRequested: true, activitySeen: true });

    assert.equal(decision.sendError, true);
    assert.equal(decision.closeCode, 1011);
    assert.equal(decision.reason, "timeout_before_final_transcript");
  });
});
