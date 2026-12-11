import { beforeEach, describe, it, expect, vi } from "vitest";
import { apiGet, apiPatch } from "@/lib/api/client";
import type * as Client from "@/lib/api/client";
import {
  getConversationHistory,
  acknowledgeConversation,
  collectConversation,
} from "./conversation";
import {
  conversationHistory,
  applicantMessage,
  capturedMember,
} from "../testing/conversation-fixture";
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof Client>()),
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
}));
describe("Provider team wire contract", () => {
  beforeEach(() => vi.clearAllMocks());
  it("retains authoritative counters, sender and first-reader snapshots", async () => {
    const message = { ...applicantMessage(), sender: capturedMember() };
    vi.mocked(apiGet).mockResolvedValue(
      conversationHistory({ messages: [message] }),
    );
    expect(await getConversationHistory("application-1")).toMatchObject({
      unreadCount: 3,
      pendingPersonalReviewCount: 20,
      personalThroughSequence: null,
      messages: [message],
    });
  });
  it("rejects malformed or partial personal data", async () => {
    for (const payload of [
      conversationHistory({ pendingPersonalReviewCount: -1 }),
      { ...conversationHistory(), personalThroughSequence: undefined },
    ]) {
      vi.mocked(apiGet).mockResolvedValue(payload);
      await expect(getConversationHistory("application-1")).rejects.toThrow();
    }
  });
  it("returns personal-only acknowledgement even when agency markedCount is zero, sending no identity", async () => {
    vi.mocked(apiPatch).mockResolvedValue({
      markedCount: 0,
      personalThroughSequence: 20,
      personalAcknowledgedCount: 20,
    });
    expect(await acknowledgeConversation("application-1", 20)).toEqual({
      markedCount: 0,
      personalThroughSequence: 20,
      personalAcknowledgedCount: 20,
    });
    expect(apiPatch).toHaveBeenCalledWith(
      "/api/v1/provider/applications/application-1/conversation/read",
      { throughSequence: 20 },
      undefined,
    );
  });
  it("collects all pages while keeping the final authoritative counters", async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(
        conversationHistory({
          messages: [applicantMessage(1)],
          hasMore: true,
          nextAfterSequence: 1,
        }),
      )
      .mockResolvedValueOnce(
        conversationHistory({
          messages: [applicantMessage(2)],
          pendingPersonalReviewCount: 21,
        }),
      );
    const result = await collectConversation(load);
    expect(result.messages.map((m) => m.sequence)).toEqual([1, 2]);
    expect(result.pendingPersonalReviewCount).toBe(21);
  });
});
