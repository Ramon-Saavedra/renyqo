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
  const respond = async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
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
      payload = createApplicantWorkspace();
      payload.conversationSummary.canCurrentUserSend = true;
      payload.activityPreview = {
        items:
          scenario.kind === "PERSONAL" ? activities.slice(0, 1) : activities,
        hasMore: scenario.kind !== "PERSONAL",
      };
      payload.attention.actionableUnreadMessageCount = acknowledged ? 0 : 3;
    } else if (pathname.endsWith("/provider/attention")) {
      payload = {
        asOf: applicantMessage().createdAt,
        totals: {
          ...emptyAttentionTotals(),
          actionableUnreadMessageCount: acknowledged ? 0 : 3,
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
      const second = new URL(request.url()).searchParams.has("cursor");
      payload = {
        asOf: applicantMessage().createdAt,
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
      reads.push(request.postDataJSON());
      if (reads.length === 1) await firstRead;
      if (failRead) {
        status = 500;
        payload = { message: "synthetic read failure" };
      } else {
        acknowledged = true;
        for (const message of messages) {
          if (message.senderType === "APPLICANT" && message.readAt === null) {
            message.readAt = applicantMessage().createdAt;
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
      payload = conversationHistory({
        messages,
        unreadCount: acknowledged ? 0 : 3,
        pendingPersonalReviewCount: acknowledged ? 0 : scenario.pending,
        personalThroughSequence: acknowledged
          ? 23
          : scenario.pending
            ? null
            : 20,
      });
    } else if (pathname.endsWith("/messages") && request.method() === "POST") {
      sends.push(request.postDataJSON());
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
    else if (pathname.endsWith("/unread-count")) payload = { unreadCount: 0 };
    else {
      unknown.push(pathname);
      status = 404;
      payload = { message: "unused fixture" };
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  };

  return {
    reads,
    sends,
    unknown,
    respond,
    releaseFirstRead,
    retryRead: () => {
      failRead = false;
    },
  };
}
