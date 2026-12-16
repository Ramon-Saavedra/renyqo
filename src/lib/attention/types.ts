import type { z } from "zod";
import type {
  applicantListingAttentionSchema,
  applicationAttentionListItemSchema,
  applicationAttentionSummarySchema,
  attentionAggregateResponseSchema,
  attentionPaginationSchema,
  attentionTargetSchema,
  attentionTotalsSchema,
  documentAttentionIndicatorSchema,
} from "./schemas";

export type AttentionTarget = z.infer<typeof attentionTargetSchema>;
export type ApplicationAttentionSummary = z.infer<
  typeof applicationAttentionSummarySchema
>;
export type ApplicantListingAttention = z.infer<
  typeof applicantListingAttentionSchema
>;
export type AttentionTotals = z.infer<typeof attentionTotalsSchema>;
export type ApplicationAttentionListItem = z.infer<
  typeof applicationAttentionListItemSchema
>;
export type AttentionPagination = z.infer<typeof attentionPaginationSchema>;
export type AttentionAggregateResponse = z.infer<
  typeof attentionAggregateResponseSchema
>;
type DocumentAttentionIndicator = z.infer<
  typeof documentAttentionIndicatorSchema
>;
export type ApplicationDocumentType = DocumentAttentionIndicator["type"];
