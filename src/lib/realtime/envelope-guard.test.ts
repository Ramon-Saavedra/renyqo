import { describe, expect, it } from "vitest";
import { setProviderRealtimeBinding } from "@/features/provider/workspaces/realtime-scope";
import { acceptsDomainEvent } from "./envelope-guard";
import type { DomainEvent } from "./event-schema";

const workspaceA = "11111111-1111-4111-8111-111111111111";
const workspaceB = "22222222-2222-4222-8222-222222222222";
const occurredAt = "2026-10-22T08:00:00.000Z";

function providerMessage(patch: Partial<DomainEvent> = {}): DomainEvent {
  return {
    eventId: "event-1",
    schemaVersion: 1,
    occurredAt,
    type: "conversation.message.created",
    applicationId: "application-1",
    conversationId: "conversation-1",
    workspaceId: workspaceA,
    membershipId: workspaceA,
    payload: { messageId: "message-1", messageSequence: 1 },
    ...patch,
  } as DomainEvent;
}

describe("acceptsDomainEvent", () => {
  it("rejects provider envelopes for applicants", () => {
    expect(acceptsDomainEvent(providerMessage(), "applicant")).toBe(false);
  });

  it("rejects mismatched provider workspaces before dispatch", () => {
    setProviderRealtimeBinding({
      workspaceId: workspaceA,
      membershipId: workspaceA,
    });
    expect(
      acceptsDomainEvent(
        providerMessage({ workspaceId: workspaceB, membershipId: workspaceB }),
        "provider",
      ),
    ).toBe(false);
    setProviderRealtimeBinding(null);
  });

  it("accepts personal review hints only for the current membership", () => {
    setProviderRealtimeBinding({
      workspaceId: workspaceA,
      membershipId: workspaceA,
    });
    expect(
      acceptsDomainEvent(
        providerMessage({
          type: "conversation.member-review.changed",
          payload: { membershipId: workspaceA, throughSequence: 3 },
        }),
        "provider",
      ),
    ).toBe(true);
    expect(
      acceptsDomainEvent(
        providerMessage({
          type: "conversation.member-review.changed",
          payload: { membershipId: workspaceB, throughSequence: 3 },
        }),
        "provider",
      ),
    ).toBe(false);
    setProviderRealtimeBinding(null);
  });

  it("accepts application.viewing.changed for the active provider binding", () => {
    setProviderRealtimeBinding({
      workspaceId: workspaceA,
      membershipId: workspaceA,
    });
    const event: DomainEvent = {
      eventId: "view-1",
      schemaVersion: 1,
      occurredAt,
      type: "application.viewing.changed",
      applicationId: "application-1",
      workspaceId: workspaceA,
      membershipId: workspaceA,
      payload: { listingId: "listing-1", workflowId: "workflow-1" },
    };
    expect(acceptsDomainEvent(event, "provider")).toBe(true);
    setProviderRealtimeBinding(null);
  });
});
