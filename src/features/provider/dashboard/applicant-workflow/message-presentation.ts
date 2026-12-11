import type { ConversationEntry } from "@/components/shared/conversation/types";
import {
  historicalMemberIdentity,
  memberIdentityLabel,
  type MemberIdentity,
  type MemberViewer,
} from "@/features/provider/member-identity/adapters";
import type { ConversationMessage } from "./api/conversation";
import { applicantWorkflowCopy } from "./copy";
import { formatWorkflowTimestamp } from "./format-timestamp";
export type ProviderMessageEntry = Extract<
  ConversationEntry,
  { kind: "message" }
> & {
  readonly authorIdentity?: MemberIdentity;
  readonly readerIdentity?: MemberIdentity;
};
const copy = applicantWorkflowCopy.messages;
export function providerMessageEntry(
  message: ConversationMessage,
  applicantName: string,
  viewer: MemberViewer | null,
): ProviderMessageEntry {
  const author =
    message.senderType === "PROVIDER"
      ? historicalMemberIdentity(message.sender, viewer)
      : null;
  const reader =
    message.senderType === "APPLICANT" && message.readAt !== null
      ? historicalMemberIdentity(message.firstReader, viewer)
      : null;
  return {
    kind: "message",
    key: message.id,
    direction: message.senderType === "PROVIDER" ? "sent" : "received",
    author: author ? memberIdentityLabel(author) : applicantName,
    time: formatWorkflowTimestamp(message.createdAt),
    iso: message.createdAt,
    body: message.body,
    ...(author ? { authorIdentity: author } : {}),
    ...(reader
      ? {
          readerIdentity: reader,
          receipt:
            reader.state === "known"
              ? copy.firstReader(memberIdentityLabel(reader))
              : copy.legacyReader,
        }
      : {}),
  };
}
