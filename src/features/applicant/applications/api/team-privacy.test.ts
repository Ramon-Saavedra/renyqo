import { describe, it, expect, vi } from "vitest";
import { apiGet } from "@/lib/api/client";
import type * as Client from "@/lib/api/client";
import { getConversationPage } from "./conversation";
import { buildMessageTimeline } from "../model/message-timeline";
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof Client>()),
  apiGet: vi.fn(),
}));

describe("Applicant messaging privacy after Provider team integration", () => {
  it("keeps protected Provider identity out of parsed client state and message presentation", async () => {
    const identity = {
      state: "CAPTURED",
      snapshot: {
        actorDisplayNameAtTime: "INTERNAL NAME",
        actorMembershipId: "INTERNAL MEMBER",
      },
    };
    vi.mocked(apiGet).mockResolvedValue({
      applicationId: "application-1",
      hasMessages: true,
      canCurrentUserSend: true,
      applicantRepliesEnabled: true,
      canCurrentUserManageApplicantReplies: false,
      sendBlockReason: null,
      unreadCount: 1,
      pendingPersonalReviewCount: 20,
      personalThroughSequence: 3,
      messages: [
        {
          id: "message-1",
          sequence: 1,
          senderType: "PROVIDER",
          body: "Agenturantwort",
          createdAt: "2026-12-11T12:00:00.000Z",
          readAt: null,
          sender: identity,
          firstReader: identity,
        },
      ],
      hasMore: false,
      nextAfterSequence: null,
    });
    const page = await getConversationPage("application-1", 0);
    const timeline = buildMessageTimeline(
      page.messages,
      new Date("2026-12-11T12:00:00.000Z"),
    );
    for (const text of [
      "INTERNAL NAME",
      "INTERNAL MEMBER",
      'sender"',
      "firstReader",
      "personalThroughSequence",
      "pendingPersonalReviewCount",
    ]) {
      expect(JSON.stringify({ page, timeline })).not.toContain(text);
    }
    expect(timeline.find((entry) => entry.kind === "message")).toMatchObject({
      author: "Anbieter",
      body: "Agenturantwort",
    });
    expect(apiGet).toHaveBeenCalledWith(
      expect.stringContaining(
        "/applicant/applications/application-1/conversation?",
      ),
      undefined,
    );
  });
});
