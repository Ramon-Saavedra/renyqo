import { z } from "zod";
import { conversationSummarySchema } from "@/components/shared/conversation/capabilities";

const dateTime = z.string().datetime();
export {
  historicalMemberSchema,
  type HistoricalMember,
} from "@/features/provider/member-identity/contracts";
import { historicalMemberSchema } from "@/features/provider/member-identity/contracts";

export const conversationMessageSchema = z.object({
  id: z.string().min(1),
  sequence: z.number().int().positive(),
  senderType: z.enum(["PROVIDER", "APPLICANT"]),
  body: z.string(),
  createdAt: dateTime,
  readAt: dateTime.nullable(),
  // Missing presentation is explicitly unattributed, never inferred from an owner.
  sender: historicalMemberSchema.optional(),
  firstReader: historicalMemberSchema.optional(),
});

export const conversationHistorySchema = conversationSummarySchema
  .extend({
    applicationId: z.string().min(1),
    conversationId: z.string().min(1).nullable(),
    openedAt: dateTime.nullable(),
    unreadCount: z.number().int().nonnegative(),
    pendingPersonalReviewCount: z.number().int().nonnegative().optional(),
    personalThroughSequence: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .optional(),
    lastMessage: conversationMessageSchema.nullable(),
    messages: z.array(conversationMessageSchema),
    hasMore: z.boolean(),
    nextAfterSequence: z.number().int().positive().nullable(),
  })
  .refine(
    (value) =>
      (value.pendingPersonalReviewCount === undefined) ===
      (value.personalThroughSequence === undefined),
  );

export const markReadSchema = z
  .object({
    markedCount: z.number().int().nonnegative(),
    personalThroughSequence: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .optional(),
    personalAcknowledgedCount: z.number().int().nonnegative().optional(),
  })
  .refine(
    (value) =>
      (value.personalThroughSequence === undefined) ===
      (value.personalAcknowledgedCount === undefined),
  );
