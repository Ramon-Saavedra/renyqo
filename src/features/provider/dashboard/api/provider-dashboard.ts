import type { ApiRequestOptions } from "@/lib/api/client";
import { getProviderListings } from "@/features/provider/listings-overview/api/provider-listings";
import type { ListingOverviewItem } from "@/features/provider/listings-overview/types";
import type { DashboardObject } from "../types";

const DATE_FORMATTER = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
});

function formatAvailableFrom(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return DATE_FORMATTER.format(date);
}

function formatDateTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return DATE_TIME_FORMATTER.format(date);
}

function mapDashboardObject(listing: ListingOverviewItem): DashboardObject {
  return {
    id: listing.id,
    responsibleMember: listing.responsibleMember ?? null,
    ...(listing.displayOrder === undefined
      ? {}
      : { displayOrder: listing.displayOrder }),
    title: listing.title,
    fullTitle: listing.title,
    objectType: listing.objectType ?? null,
    district: listing.displayAddress,
    address: listing.displayAddress,
    coldRent: listing.coldRent,
    livingArea: listing.livingArea,
    rooms: String(listing.rooms),
    availableFrom: formatAvailableFrom(listing.availableFrom ?? null),
    publishedAt: formatDateTime(listing.publishedAt),
    updatedAt: formatDateTime(listing.updatedAt),
    status: listing.status,
    activeApplicationsCount: listing.activeApplicationsCount,
    coverImageUrl: listing.coverImageUrl ?? null,
    attention: listing.attention,
    needsAttention: listing.needsAttention,
  };
}

export async function getProviderDashboardObjects(
  providerOptions?: ApiRequestOptions,
): Promise<readonly DashboardObject[]> {
  const listings = await getProviderListings(providerOptions);
  return listings.map(mapDashboardObject);
}
