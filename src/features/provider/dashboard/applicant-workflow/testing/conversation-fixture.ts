import type {
  ConversationHistory,
  ConversationMessage,
} from "../api/conversation";
import type { HistoricalMember } from "../api/conversation-contract";
import { workspaceA } from "@/features/provider/workspaces/testing/workspace-fixture";

export const at = "2026-12-11T12:00:00.000Z";
export const memberB = "33333333-3333-4333-8333-333333333333";
export function capturedMember(
  id = workspaceA,
  name = "Historischer Name",
): HistoricalMember {
  return {
    state: "CAPTURED",
    snapshot: {
      snapshotVersion: 1,
      actorUserId: id,
      actorMembershipId: id,
      actorWorkspaceId: workspaceA,
      actorRoleAtTime: "AGENT",
      actorDisplayNameAtTime: name,
      actorColorAtTime: "ROYAL_BLUE",
      capturedAt: at,
    },
  };
}
export function applicantMessage(sequence = 1): ConversationMessage {
  return {
    id: `message-${sequence}`,
    sequence,
    senderType: "APPLICANT",
    body: `Nachricht ${sequence}`,
    createdAt: at,
    readAt: at,
    firstReader: capturedMember(),
  };
}
export function conversationHistory(
  overrides: Partial<ConversationHistory> = {},
): ConversationHistory {
  return {
    applicationId: "application-1",
    conversationId: "conversation-1",
    openedAt: at,
    hasMessages: true,
    canCurrentUserSend: true,
    applicantRepliesEnabled: true,
    canCurrentUserManageApplicantReplies: true,
    sendBlockReason: null,
    unreadCount: 3,
    pendingPersonalReviewCount: 20,
    personalThroughSequence: null,
    lastMessage: null,
    messages: [applicantMessage()],
    hasMore: false,
    nextAfterSequence: null,
    ...overrides,
  };
}
