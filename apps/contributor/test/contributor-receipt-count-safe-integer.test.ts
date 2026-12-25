// spec/contributor/evidence.md, "A receipt verifies only under its exact published schema version, signing payload and Ed25519 device key"
import { describe, expect, it } from "vitest";
import { type ReceiptRegistry, parseRunReceipt } from "../src/client/receipts/receipt.ts";

const REGISTRY: ReceiptRegistry = [
  {
    id: "slopdotcash",
    repositories: ["SlopDotCash/slopdotcash"],
    skillSourcePath: "skills/project-contributor-template/SKILL.md",
  },
];

function receiptWithTotalTokens(totalTokens: number) {
  return {
    schemaVersion: "1",
    runId: "run_01J00000000000000000000000",
    projectId: "slopdotcash",
    repositoryId: "SlopDotCash/slopdotcash",
    startedAt: "2026-12-01T00:00:00.000Z",
    completedAt: "2026-12-01T00:05:00.000Z",
    provider: "anthropic",
    model: "claude-opus-4-6",
    client: "claude-code",
    skillRevision: `SlopDotCash/slopdotcash@${"1".repeat(40)}:skills/project-contributor-template/SKILL.md`,
    skillSha256: "a".repeat(64),
    usage: {
      source: "ccusage-session-v20",
      confidence: "exact",
      inputTokens: 0,
      outputTokens: 0,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      totalTokens,
      costMicroUsd: "0",
      sessionCount: 1,
    },
    trajectorySha256: null,
    traceUpload: null,
    signatureAlgorithm: "ed25519",
    devicePublicKey: "A".repeat(54),
    deviceKeyId: "b".repeat(64),
    deviceSignature: "B".repeat(86),
  };
}

describe("parseRunReceipt usage counts", () => {
  it("accepts the largest safe integer count", () => {
    expect(parseRunReceipt(receiptWithTotalTokens(Number.MAX_SAFE_INTEGER), REGISTRY).kind).toBe("valid");
  });

  it("refuses a count above the safe integer range", () => {
    expect(parseRunReceipt(receiptWithTotalTokens(Number.MAX_SAFE_INTEGER + 1), REGISTRY)).toEqual({
      kind: "invalid",
      reason: "run marker.usage.total_tokens must be a non-negative safe integer",
    });
  });
});
