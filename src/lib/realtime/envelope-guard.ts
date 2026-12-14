import type { DomainEvent } from "./event-schema";
import {
  applicantEnvelopeClean,
  providerEnvelopeMatches,
} from "@/features/provider/workspaces/realtime-scope";
import type { GlobalAttentionRole } from "@/lib/attention/global-attention";

export function acceptsDomainEvent(
  event: DomainEvent,
  role: GlobalAttentionRole,
): boolean {
  if (role === "applicant") {
    if (!applicantEnvelopeClean(event)) return false;
    if (event.type === "conversation.member-review.changed") return false;
    return true;
  }
  if (event.type === "notifications.changed") {
    if (!event.workspaceId || !event.membershipId) return false;
    return providerEnvelopeMatches(event);
  }
  if (!providerEnvelopeMatches(event)) return false;
  if (event.type === "conversation.member-review.changed") {
    const envelopeMembershipId = event.membershipId;
    if (!envelopeMembershipId) return false;
    return (
      event.payload.membershipId.toLowerCase() ===
      envelopeMembershipId.toLowerCase()
    );
  }
  return true;
}
