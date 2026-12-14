export function memberConversationCase({
  scenario,
  runtime,
  workspaceId,
  colleagueId,
  thirdMemberId,
  user,
}) {
  const {
    createApplicantWorkspace,
    conversationHistory,
    applicantMessage,
    capturedMember,
    current,
    discovery,
    emptyAttentionTotals,
    MEMBER_COLOR_IDS,
  } = runtime;
  let acknowledged = false;
  let personalPending = scenario.pending;
  let personalThrough = Math.max(0, 20 - scenario.pending) || null;
  let teamUnreadAttention = 3;
  let notificationUnread = 2;

  const metrics = {
    workspaceFetches: 0,
    activityFetches: 0,
    conversationFetches: 0,
    viewingFetches: 0,
    attentionFetches: 0,
  };
  let failRead = true;
  let releaseFirstRead;
  const firstRead = new Promise((resolve) => {
    releaseFirstRead = resolve;
  });
  const reads = [],
    sends = [],
    unknown = [];
  const captured = (id, name, color) => {
    const actor = capturedMember(id, name);
    return {
      ...actor,
      snapshot: { ...actor.snapshot, actorColorAtTime: color },
    };
  };
  const activities = [
    {
      id: "activity-anna",
      type: "DOCUMENT_REQUESTED",
      actorType: "PROVIDER",
      actor: captured(workspaceId, "Anna Historisch", "ROYAL_BLUE"),
      occurredAt: applicantMessage().createdAt,
      payload: { documentType: "SCHUFA" },
    },
    {
      id: "activity-bruno",
      type: "VIEWING_PROPOSED",
      actorType: "PROVIDER",
      actor: captured(colleagueId, "Bruno Historisch", "BURGUNDY"),
      occurredAt: applicantMessage().createdAt,
      payload: null,
    },
    {
      id: "activity-clara",
      type: "DOCUMENT_REVIEWED",
      actorType: "PROVIDER",
      actor: captured(thirdMemberId, "Clara Historisch", "EMERALD_GREEN"),
      occurredAt: applicantMessage().createdAt,
      payload: { documentType: "SCHUFA" },
    },
  ];
  const messages = Array.from({ length: 23 }, (_, n) => ({
    ...applicantMessage(n + 1),
    firstReader: captured(workspaceId, "Anna Historisch", "ROYAL_BLUE"),
    body:
      n === 22
        ? "Vielen Dank! Was soll ich zur Besichtigung mitbringen?"
        : n === 21
          ? "Donnerstag um 17 Uhr passt uns gut."
          : n === 20
            ? "Ist auch ein Kellerraum verfügbar?"
            : `Rückfrage zur Wohnung (${n + 1})`,
    readAt: n < 20 ? applicantMessage().readAt : null,
  }));
  if (scenario.kind !== "PERSONAL")
    for (const [index, color] of MEMBER_COLOR_IDS.entries()) {
      const id = `aaaa${index.toString(16).padStart(4, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
      messages.push({
        ...applicantMessage(24 + index),
        senderType: "PROVIDER",
        body: "Historischer Beitrag",
        sender: captured(id, `Palette-${color}`, color),
      });
    }
  if (scenario.kind !== "PERSONAL")
    messages.push({
      ...applicantMessage(41),
      senderType: "PROVIDER",
      body: "Historischer Beitrag mit langem Namen",
      sender: captured(
        "55555555-5555-4555-8555-555555555555",
        "Alexandra-Maria Historische Mitarbeiterin mit einem sehr langen Familiennamen",
        "COPPER",
      ),
    });
  messages.push(
    {
      ...applicantMessage(42),
      senderType: "PROVIDER",
      body: "Die Unterlagen sind angekommen, vielen Dank.",
      sender: { state: "LEGACY_UNSNAPSHOTTED", snapshot: null },
    },
    {
      ...applicantMessage(43),
      senderType: "PROVIDER",
      body: "Bitte bringen Sie Ihren Ausweis mit. Wir freuen uns auf Sie.",
      sender: captured(workspaceId, "Anna Historisch", "ROYAL_BLUE"),
    },
    {
      ...applicantMessage(44),
      senderType: "PROVIDER",
      body: "Ja, ein Kellerraum gehört zur Wohnung. Ich zeige ihn Ihnen vor Ort.",
      sender: captured(colleagueId, "Bruno Historisch", "BURGUNDY"),
    },
    {
      ...applicantMessage(45),
      senderType: "PROVIDER",
      body: "Der Termin ist bestätigt. Ich übernehme die Schlüsselübergabe.",
      sender: captured(thirdMemberId, "Clara Historisch", "EMERALD_GREEN"),
    },
  );
  if (scenario.kind === "PERSONAL")
    messages.splice(
      0,
      messages.length,
      ...messages.filter(
        (m) =>
          m.senderType === "APPLICANT" ||
          m.sender?.state !== "CAPTURED" ||
          m.sender.snapshot.actorMembershipId === workspaceId,
      ),
    );
  const createdAt = applicantMessage().createdAt;

  async function resolveFixtureRequest({
    method,
    pathname,
    searchParams,
    body,
  }) {
    let payload;
    let status = 200;
    if (pathname.endsWith("/auth/me")) payload = user;
    else if (pathname.endsWith("/csrf-token"))
      payload = { csrfToken: "synthetic" };
    else if (pathname.endsWith("/onboarding-state"))
      payload = { nextStep: "dashboard" };
    else if (pathname.endsWith("/workspaces/current")) {
      payload = current();
      payload.membership.id = scenario.member;
      payload.membership.colorId =
        scenario.member === workspaceId
          ? "ROYAL_BLUE"
          : scenario.member === colleagueId
            ? "BURGUNDY"
            : "EMERALD_GREEN";
      payload.workspace.kind = scenario.kind;
    } else if (pathname.endsWith("/workspaces")) {
      payload = [
        {
          ...discovery(),
          membershipId: scenario.member,
          kind: scenario.kind,
        },
      ];
    } else if (pathname.endsWith("/workspace")) {
      metrics.workspaceFetches += 1;
      payload = createApplicantWorkspace();
      payload.conversationSummary.canCurrentUserSend = true;
      payload.activityPreview = {
        items:
          scenario.kind === "PERSONAL" ? activities.slice(0, 1) : activities,
        hasMore: scenario.kind !== "PERSONAL",
      };
      const teamUnread = acknowledged ? 0 : teamUnreadAttention;
      payload.attention.actionableUnreadMessageCount = teamUnread;
    } else if (pathname.endsWith("/viewing-workflow")) {
      metrics.viewingFetches += 1;
      payload = runtime.viewingSnapshot();
    } else if (pathname.endsWith("/provider/attention")) {
      metrics.attentionFetches += 1;
      payload = {
        asOf: createdAt,
        totals: {
          ...emptyAttentionTotals(),
          actionableUnreadMessageCount: acknowledged ? 0 : teamUnreadAttention,
        },
        listings: [],
        items: [],
        pagination: {
          offset: 0,
          limit: 20,
          totalApplications: 0,
          hasMore: false,
        },
      };
    } else if (pathname.endsWith("/activity")) {
      metrics.activityFetches += 1;
      const second = searchParams.has("cursor");
      payload = {
        asOf: createdAt,
        items: second
          ? [{ ...activities[2], id: "activity-clara-page2" }]
          : activities,
        pagination: {
          hasMore: !second,
          limit: 20,
          nextCursor: second ? null : "next-page",
        },
        totalCount: 4,
      };
    } else if (pathname.endsWith("/conversation/read")) {
      reads.push(body);
      if (reads.length === 1) await firstRead;
      if (failRead) {
        status = 500;
        payload = { message: "synthetic read failure" };
      } else {
        acknowledged = true;
        for (const message of messages) {
          if (message.senderType === "APPLICANT" && message.readAt === null) {
            message.readAt = createdAt;
            message.firstReader = captured(
              scenario.member,
              "Aktueller Name",
              scenario.member === workspaceId
                ? "ROYAL_BLUE"
                : scenario.member === colleagueId
                  ? "BURGUNDY"
                  : "EMERALD_GREEN",
            );
          }
        }
        payload = {
          markedCount: 3,
          personalAcknowledgedCount: scenario.pending + 3,
          personalThroughSequence: 23,
        };
      }
    } else if (pathname.endsWith("/conversation")) {
      metrics.conversationFetches += 1;
      payload = conversationHistory({
        messages,
        unreadCount: acknowledged ? 0 : teamUnreadAttention,
        pendingPersonalReviewCount: acknowledged ? 0 : personalPending,
        personalThroughSequence: acknowledged ? 23 : personalThrough,
      });
    } else if (pathname.endsWith("/messages") && method === "POST") {
      sends.push(body);
      payload = {
        ...applicantMessage(Math.max(...messages.map((m) => m.sequence)) + 1),
        senderType: "PROVIDER",
        body: sends.at(-1).body,
        sender: captured(
          scenario.member,
          "Aktueller Name",
          scenario.member === workspaceId
            ? "ROYAL_BLUE"
            : scenario.member === colleagueId
              ? "BURGUNDY"
              : "EMERALD_GREEN",
        ),
      };
      messages.push(payload);
    } else if (pathname.endsWith("/verification-requirements")) {
      payload = {
        items: [],
        pagination: { limit: 100, hasMore: false, nextCursor: null },
        totalCount: 0,
      };
    } else if (pathname.endsWith("/document-requests")) payload = [];
    else if (pathname.includes("/provider/listings/")) {
      payload = {
        id: "listing-1",
        title: "Wohnung in Berlin",
        status: "PUBLISHED",
        objectType: "APARTMENT",
        street: "Musterstraße 1",
        zip: "10115",
        city: "Berlin",
        showExactAddress: false,
        coldRent: "1200",
        additionalCosts: 180,
        deposit: 2400,
        depositMonths: 2,
        livingArea: "70",
        rooms: "2.5",
        bedrooms: 1,
        availableFrom: "2026-08-01",
        shortDescription: "Helle Wohnung",
        schufaRequired: true,
        incomeProofRequired: false,
        minimumHouseholdNetIncome: "3000",
        suitableForPeopleCount: 2,
        petsPolicy: "BY_ARRANGEMENT",
        smokingPolicy: "NOT_ALLOWED",
        images: [],
        createdAt: createdAt,
        updatedAt: createdAt,
        publishedAt: createdAt,
      };
    } else if (pathname.endsWith("/notifications/unread-count")) {
      payload = {
        asOf: createdAt,
        unreadCount: notificationUnread,
        nextRevalidateAt: null,
      };
    } else if (pathname.endsWith("/notifications/read-all")) payload = {};
    else if (pathname.endsWith("/notifications") && method === "POST") {
      payload = {};
    } else if (
      pathname.includes("/notifications/") &&
      pathname.endsWith("/read")
    ) {
      payload = {};
    } else if (pathname.endsWith("/notifications")) {
      payload = {
        schemaVersion: 1,
        asOf: createdAt,
        items: [],
        unreadCount: notificationUnread,
        nextRevalidateAt: null,
        nextCursor: null,
      };
    } else {
      unknown.push(pathname);
      status = 404;
      payload = { message: "unused fixture" };
    }
    return { status, payload };
  }

  const respond = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const result = await resolveFixtureRequest({
      method: request.method(),
      pathname: url.pathname,
      searchParams: url.searchParams,
      body: request.postDataJSON(),
    });
    await route.fulfill({
      status: result.status,
      contentType: "application/json",
      body: JSON.stringify(result.payload),
    });
  };

  const handleHttpRequest = async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const body = await new Promise((resolve, reject) => {
      let raw = "";
      req.on("data", (chunk) => {
        raw += chunk;
      });
      req.on("end", () => {
        try {
          resolve(raw ? JSON.parse(raw) : undefined);
        } catch (error) {
          reject(error);
        }
      });
      req.on("error", reject);
    });
    try {
      const result = await resolveFixtureRequest({
        method: req.method ?? "GET",
        pathname: url.pathname,
        searchParams: url.searchParams,
        body,
      });
      res.writeHead(result.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(result.payload));
    } catch {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "fixture error" }));
    }
  };

  return {
    reads,
    sends,
    unknown,
    metrics,
    respond,
    handleHttpRequest,
    releaseFirstRead,
    retryRead: () => {
      failRead = false;
    },
    acknowledgePersonalHistory: () => {
      personalPending = 0;
      personalThrough = 20;
    },
    receiveApplicantMessage: () => {
      const sequence =
        Math.max(...messages.map((message) => message.sequence)) + 1;
      messages.push({
        ...applicantMessage(sequence),
        readAt: null,
        firstReader: null,
      });
      teamUnreadAttention += 1;
    },
    setNotificationUnread: (value) => {
      notificationUnread = value;
    },
  };
}
