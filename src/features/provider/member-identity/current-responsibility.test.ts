import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet } from "@/lib/api/client";
import { emptyAttentionTotals } from "@/lib/attention/fixtures";
import { getProviderListingsOverview } from "../listings-overview/api/provider-listings-overview";
import { mapProviderListingDetail } from "../listing-detail/api/provider-listing-detail";
import { getProviderDashboardObjects } from "../dashboard/api/provider-dashboard";
import { workspaceA } from "../workspaces/testing/workspace-fixture";
vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn() }));
const member = {
  workspaceId: workspaceA,
  membershipId: workspaceA,
  displayName: "Anna Aktuell",
  colorId: "ROYAL_BLUE",
};
const detail = {
  status: "PUBLISHED",
  displayOrder: 1,
  id: "listing",
  title: "Wohnung",
  responsibleMember: { ...member, displayName: "Older detail snapshot" },
};
function page(value: unknown) {
  return {
    items: [
      {
        listing: {
          id: "listing",
          title: "Wohnung",
          city: "Berlin",
          coldRent: 900,
          status: "PUBLISHED",
          imageUrl: null,
          responsibleMember: value,
        },
        activeApplicationsCount: 1,
        waitingCount: 0,
        exitedApplicationsCount: 0,
        attention: emptyAttentionTotals(),
      },
    ],
    pagination: { limit: 100, hasMore: false, nextCursor: null },
    totalCount: 1,
  };
}
function respond(value: unknown) {
  vi.mocked(apiGet).mockImplementation(async (path) =>
    String(path).endsWith("/listings") ? [detail] : page(value),
  );
}
describe("current responsibility contracts", () => {
  beforeEach(() => vi.clearAllMocks());
  it("preserves the overview identity through the dashboard without extra calls", async () => {
    respond(member);
    const options = { headers: { "x-workspace-id": workspaceA } };
    expect(
      (await getProviderDashboardObjects(options))[0]?.responsibleMember,
    ).toEqual(member);
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(
      vi.mocked(apiGet).mock.calls.every((call) => call[1] === options),
    ).toBe(true);
  });
  it("does not override explicit null or malformed overview identity with the separate detail response", async () => {
    for (const value of [
      null,
      { ...member, membershipId: "bad" },
      { ...member, displayName: " " },
    ]) {
      respond(value);
      expect(
        (await getProviderListingsOverview())[0]?.responsibleMember,
      ).toBeNull();
    }
  });
  it("supports older compact responses while retaining neutral unknown colors", async () => {
    respond(undefined);
    expect(
      (await getProviderListingsOverview())[0]?.responsibleMember?.displayName,
    ).toBe("Older detail snapshot");
    respond({ ...member, colorId: "unknown" });
    expect((await getProviderListingsOverview())[0]?.responsibleMember).toEqual(
      { ...member, colorId: null },
    );
  });
  it("maps detail payloads and legacy absence using the same schema", () => {
    expect(
      mapProviderListingDetail({ ...detail, responsibleMember: member })
        ?.responsibleMember,
    ).toEqual(member);
    expect(
      mapProviderListingDetail({ id: "legacy", status: "DRAFT" })
        ?.responsibleMember,
    ).toBeNull();
    expect(
      mapProviderListingDetail({
        ...detail,
        responsibleMember: { ...member, workspaceId: "bad" },
      })?.responsibleMember,
    ).toBeNull();
  });
});
