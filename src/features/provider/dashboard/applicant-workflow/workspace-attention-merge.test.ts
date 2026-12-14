import { describe, expect, it } from "vitest";
import { createApplicantWorkspace } from "./testing/workspace-fixture";
import { mergeWorkspaceAttentionFields } from "./workspace-attention-merge";

describe("mergeWorkspaceAttentionFields", () => {
  it("updates attention without replacing the stable snapshot key", () => {
    const current = createApplicantWorkspace();
    const fresh = {
      ...current,
      attention: {
        ...current.attention,
        actionableUnreadMessageCount: 9,
      },
    };
    const merged = mergeWorkspaceAttentionFields(current, fresh);
    expect(merged.asOf).toBe(current.asOf);
    expect(merged.documentsSummary).toBe(current.documentsSummary);
    expect(merged.attention.actionableUnreadMessageCount).toBe(9);
  });
});
