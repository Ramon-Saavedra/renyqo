import type { ConversationHistory } from "./api/conversation";

// Select a client-observed cutoff, not a derived unread/personal counter.
export function acknowledgementCutoff(
  snapshot: ConversationHistory,
  acknowledgedThrough = 0,
): number | null {
  const personal = snapshot.personalThroughSequence;
  const through = snapshot.messages.reduce((max, message) => {
    if (message.senderType !== "APPLICANT") return max;
    const needsReview =
      personal === undefined
        ? message.readAt === null
        : message.sequence > (personal ?? 0);
    return needsReview && message.sequence > acknowledgedThrough
      ? Math.max(max, message.sequence)
      : max;
  }, 0);
  return through || null;
}
