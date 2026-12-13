import type { CurrentMember } from "@/features/provider/member-identity/contracts";
import type { AttentionTotals } from "@/lib/attention/types";
import type { ObjectTypeBackend } from "@/lib/api/listings";

export const LISTING_STATUS = [
  "published",
  "draft",
  "paused",
  "retired",
  "rented",
] as const;

export type ListingStatus = (typeof LISTING_STATUS)[number];

export const MAX_ACTIVE_APPLICATIONS = 5;

export interface ListingOverviewItem {
  readonly responsibleMember?: CurrentMember | null;
  readonly id: string;
  readonly displayOrder?: number | null;
  readonly title: string;
  readonly objectType: ObjectTypeBackend | null;
  readonly displayAddress: string;
  readonly coverImageUrl?: string | null;

  readonly coldRent: number;
  readonly deposit?: number;
  readonly depositMonths?: number;
  readonly livingArea: number;
  readonly rooms: number;

  readonly status: ListingStatus;

  readonly activeApplicationsCount: number;

  readonly attention: AttentionTotals;
  readonly needsAttention: boolean;

  readonly createdAt: string;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
  readonly availableFrom?: string | null;
}

export const SORT_KEYS = ["updated", "created", "applications"] as const;

export type SortKey = (typeof SORT_KEYS)[number];

export const STATUS_FILTER_KEYS = [
  "alle",
  "published",
  "draft",
  "paused",
  "retired",
  "attention",
] as const;

export type StatusFilterKey = (typeof STATUS_FILTER_KEYS)[number];

export type StatusCounts = Record<StatusFilterKey, number>;

export const ROW_ACTIONS = [
  "details",
  "edit",
  "publish",
  "draft",
  "archive",
] as const;

export type RowAction = (typeof ROW_ACTIONS)[number];
