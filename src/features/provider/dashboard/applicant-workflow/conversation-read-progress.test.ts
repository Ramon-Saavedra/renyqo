import { describe, it, expect } from "vitest";
import { acknowledgementCutoff } from "./conversation-read-progress";
import {
  applicantMessage,
  conversationHistory,
} from "./testing/conversation-fixture";

describe("member-aware acknowledgement cutoff", () => {
  const messages = Array.from({ length: 23 }, (_, n) => ({
    ...applicantMessage(n + 1),
    readAt: n < 20 ? applicantMessage().readAt : null,
  }));
  it("acknowledges member B's agency-read history and respects A's existing cursor (D1)", () => {
    expect(
      acknowledgementCutoff(
        conversationHistory({
          messages: messages.slice(0, 20),
          personalThroughSequence: null,
        }),
      ),
    ).toBe(20);
    expect(
      acknowledgementCutoff(
        conversationHistory({
          messages: messages.slice(0, 20),
          personalThroughSequence: 20,
          pendingPersonalReviewCount: 0,
        }),
      ),
    ).toBeNull();
    expect(
      acknowledgementCutoff(
        conversationHistory({
          messages,
          personalThroughSequence: 20,
          pendingPersonalReviewCount: 0,
        }),
      ),
    ).toBe(23);
  });
  it("does not acknowledge Provider messages or regress a successful cutoff (D2)", () => {
    const snapshot = conversationHistory({
      messages: [{ ...applicantMessage(24), senderType: "PROVIDER" }],
      personalThroughSequence: 20,
    });
    expect(acknowledgementCutoff(snapshot)).toBeNull();
    expect(
      acknowledgementCutoff(conversationHistory({ messages }), 23),
    ).toBeNull();
  });
  it("retains explicit legacy compatibility without manufacturing a personal cursor", () => {
    const { pendingPersonalReviewCount, personalThroughSequence, ...legacy } =
      conversationHistory({ messages });
    expect(pendingPersonalReviewCount).toBe(20);
    expect(personalThroughSequence).toBeNull();
    expect(acknowledgementCutoff(legacy)).toBe(23);
  });
});
