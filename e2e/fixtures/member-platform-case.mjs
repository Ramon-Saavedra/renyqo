import { memberConversationCase } from "./member-conversation-case.mjs";
export const workspaceId = "11111111-1111-4111-8111-111111111111";
export const members = [
  {
    membershipId: workspaceId,
    workspaceId,
    displayName: "Anna Keller",
    colorId: "ROYAL_BLUE",
  },
  {
    membershipId: "33333333-3333-4333-8333-333333333333",
    workspaceId,
    displayName: "Bruno Hoffmann",
    colorId: "BURGUNDY",
  },
  {
    membershipId: "44444444-4444-4444-8444-444444444444",
    workspaceId,
    displayName:
      "Alexandra-Maria Elisabeth von Hohenstein-Winterberg-Sommerfeld",
    colorId: "EMERALD_GREEN",
  },
];
export function platformCase(runtime, user, scenario = {}) {
  const viewer = scenario.member ?? workspaceId;
  const base = memberConversationCase({
    scenario: {
      kind: "ORGANIZATION",
      member: viewer,
      pending: viewer === workspaceId ? 0 : 20,
    },
    runtime,
    workspaceId,
    colleagueId: members[1].membershipId,
    thirdMemberId: members[2].membershipId,
    user,
  });
  base.releaseFirstRead();
  base.retryRead();
  const at = "2026-12-13T09:00:00.000Z";
  const titles = [
    "Altbauwohnung am Park",
    "Familienwohnung in Pankow",
    "Dachgeschoss mit Südterrasse",
  ];
  const listings = members.map((member, i) => ({
    id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${i + 1}`,
    workspaceId,
    displayOrder: i + 1,
    title: titles[i],
    objectType: "APARTMENT",
    status: "PUBLISHED",
    city: "Berlin",
    zip: "10405",
    street: `Parkstraße ${12 + i}`,
    district: "Prenzlauer Berg",
    country: "DE",
    coldRent: 1040 + i * 210,
    livingArea: 65 + i * 12,
    rooms: 2 + i,
    bedrooms: 1 + i,
    additionalCosts: 180,
    depositMonths: 3,
    deposit: 3120,
    showExactAddress: true,
    shortDescription: "Helle Wohnung mit ruhiger Ausrichtung zum Innenhof.",
    photos: [],
    images: [],
    minimumHouseholdNetIncome: null,
    schufaRequired: true,
    incomeProofRequired: true,
    suitableForPeopleCount: 4,
    petsPolicy: "BY_ARRANGEMENT",
    smokingPolicy: "NOT_ALLOWED",
    createdAt: at,
    updatedAt: at,
    publishedAt: at,
    availableFrom: "2027-01-15T00:00:00.000Z",
    responsibleMembershipId: member.membershipId,
    responsibleMember: { ...member },
    activeApplicationsCount: 1,
  }));
  // Explicit synthetic archive state for the existing client's archive/filter path.
  listings.push({
    ...listings[0],
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
    title: "Archivierte Wohnung am Park",
    displayOrder: null,
    status: "RETIRED",
    activeApplicationsCount: 0,
  });
  const metadataCalls = [],
    requests = [],
    unknown = base.unknown;
  let identityMode = "known",
    decisionMode = "known";
  const actor = (member, i) => {
    const captured = runtime.capturedMember(
      member.membershipId,
      i === 0 ? "Anna Sommer" : member.displayName,
    );
    captured.snapshot.actorColorAtTime = member.colorId;
    captured.snapshot.actorRoleAtTime = i === 0 ? "OWNER" : "AGENT";
    return decisionMode === "legacy"
      ? { state: "LEGACY_UNSNAPSHOTTED", snapshot: null }
      : captured;
  };
  function currentMember(listing) {
    if (identityMode === "missing") return null;
    if (identityMode === "foreign")
      return {
        ...listing.responsibleMember,
        workspaceId: "22222222-2222-4222-8222-222222222222",
      };
    return listing.responsibleMember;
  }
  const visible = () =>
    scenario.role === "AGENT"
      ? listings.filter((l) => l.responsibleMembershipId === viewer)
      : listings;
  async function respond(route) {
    const request = route.request(),
      url = new URL(request.url()),
      p = url.pathname;
    requests.push({
      path: p,
      method: request.method(),
      workspace: request.headers()["x-workspace-id"],
    });
    let payload;
    if (p.endsWith("/provider/listings/overview")) {
      const rows = visible();
      payload = {
        items: rows.map((l, i) => ({
          listing: {
            id: l.id,
            title: l.title,
            city: l.city,
            coldRent: l.coldRent,
            status: l.status,
            imageUrl: null,
            responsibleMembershipId: l.responsibleMembershipId,
            responsibleMember: currentMember(l),
          },
          activeApplicationsCount: l.activeApplicationsCount,
          waitingCount: 0,
          exitedApplicationsCount: 0,
          attention: {
            ...runtime.emptyAttentionTotals(),
            actionableUnreadMessageCount: i === 0 ? 3 : 0,
          },
        })),
        pagination: { limit: 100, hasMore: false, nextCursor: null },
        totalCount: rows.length,
      };
    } else if (p.endsWith("/provider/listings"))
      payload = visible().map((l) => ({
        ...l,
        responsibleMember: currentMember(l),
      }));
    else if (/\/provider\/listings\/[^/]+$/.test(p)) {
      const listing = listings.find((l) => l.id === p.split("/").at(-1));
      payload = { ...listing, responsibleMember: currentMember(listing) };
    } else if (p.endsWith("/active-applications")) {
      const listingId = p.split("/").at(-2);
      payload = [
        {
          id: "application-1",
          listingId,
          status: "ACTIVE",
          activeAt: at,
          applicant: {
            name: "Maria Schneider",
            peopleCount: 2,
            warnings: [],
            introduction: "Wir suchen langfristig eine ruhige Wohnung.",
          },
          attention: runtime.emptyApplicationAttentionSummary(),
        },
      ];
    } else if (p.endsWith("/waiting-count")) payload = { waitingCount: 0 };
    else if (p.endsWith("/recent-exits") || p.endsWith("/exited-applications"))
      payload = {
        asOf: at,
        items: [],
        totalCount: 0,
        pagination: { limit: 20, hasMore: false, nextCursor: null },
      };
    else if (p.endsWith("/verification-requirements")) {
      metadataCalls.push({
        path: p,
        workspace: request.headers()["x-workspace-id"],
      });
      payload = {
        items: members.map((member, i) => ({
          id: `request-${i + 1}`,
          round: 1,
          decision: {
            id: `decision-${i + 1}`,
            outcome: ["SATISFIED", "NOT_SATISFIED", "WAIVED"][i],
            decidedAt: at,
            actor: actor(member, i),
          },
        })),
        pagination: { limit: 100, hasMore: false, nextCursor: null },
        totalCount: 3,
      };
    } else if (p.endsWith("/workspace")) {
      payload = runtime.createApplicantWorkspace();
      payload.asOf = at;
      payload.documentsSummary = {
        canRequestDocuments: true,
        counts: {
          processingCount: 0,
          requestedCount: 0,
          reviewRequiredCount: 0,
          reviewedCount: 3,
          uploadRequiredCount: 0,
        },
        currentRequests: members.map((m, i) => ({
          requestId: `request-${i + 1}`,
          type: ["SCHUFA", "INCOME_PROOF", "IDENTITY_DOCUMENT"][i],
          customLabel: null,
          status: "REVIEWED",
          requestedAt: at,
          closedAt: null,
          documentId: `file-${i + 1}`,
          canUpload: false,
          canDownload: true,
          canReview: false,
          canCancel: false,
          canRequestReplacement: true,
        })),
      };
    } else if (p.endsWith("/workspaces/current")) {
      payload = runtime.current();
      payload.membership.id = viewer;
      payload.membership.role = scenario.role ?? "OWNER";
      payload.membership.colorId = members.find(
        (m) => m.membershipId === viewer,
      ).colorId;
    } else if (p.endsWith("/workspaces")) {
      payload = [
        {
          ...runtime.discovery(),
          membershipId: viewer,
          role: scenario.role ?? "OWNER",
        },
      ];
    } else return base.respond(route);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  }
  return {
    handleHttpRequest: base.handleHttpRequest,
    respond,
    listings,
    requests,
    metadataCalls,
    unknown,
    setIdentityMode: (value) => (identityMode = value),
    setDecisionMode: (value) => (decisionMode = value),
  };
}
