import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import {
  WorkspaceFixture,
  workspaceA,
} from "@/features/provider/workspaces/testing/workspace-fixture";
import { apiGet } from "@/lib/api/client";
import type * as Client from "@/lib/api/client";
import { getActivityPage } from "./api/activity";
import { activityItemSchema } from "./api/workspace";
import {
  buildApplicantWorkflowModel,
  workflowListingContext,
} from "./workflow-model";
import { ActivitySection } from "./components/ActivitySection";
import { capturedMember, memberB, at } from "./testing/conversation-fixture";
import { createApplicantWorkspace } from "./testing/workspace-fixture";
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof Client>()),
  apiGet: vi.fn(),
}));
function activity(id: string, name: string, member = workspaceA) {
  return {
    id,
    type: "DOCUMENT_REQUESTED" as const,
    actorType: "PROVIDER" as const,
    actor: capturedMember(member, name),
    occurredAt: at,
    payload: { documentType: "SCHUFA" as const },
  };
}
describe("Provider historical activity identity", () => {
  it("retains structured actor in both workspace schema/model and paginated HTTP", async () => {
    const item = activity("a", "Anna histórica");
    expect(activityItemSchema.parse(item).actor).toEqual(item.actor);
    vi.mocked(apiGet).mockResolvedValue({
      asOf: at,
      items: [item],
      pagination: { hasMore: false, limit: 20, nextCursor: null },
      totalCount: 1,
    });
    expect(
      (await getActivityPage("application-1", null)).items[0]?.actor,
    ).toEqual(item.actor);
    const base = createApplicantWorkspace();
    const model = buildApplicantWorkflowModel(
      { ...base, activityPreview: { items: [item], hasMore: false } },
      workflowListingContext(null, null),
    );
    expect(model.activity[0]).toMatchObject({
      actor: item.actor,
      text: "Anna histórica · SCHUFA-Auskunft angefordert",
    });
  });
  it("shows the actual employee in collapsed/expanded activity; equal colors are not identities", () => {
    const base = createApplicantWorkspace();
    const model = buildApplicantWorkflowModel(
      {
        ...base,
        activityPreview: {
          items: [
            activity("a", "Anna histórica"),
            activity("b", "Bruno histórico", memberB),
            { ...activity("c", "ignored"), actorType: "SYSTEM" },
            { ...activity("d", "ignored"), actorType: "APPLICANT" },
          ],
          hasMore: false,
        },
      },
      workflowListingContext(null, null),
    );
    render(
      <WorkspaceFixture>
        <ActivitySection model={model} />
      </WorkspaceFixture>,
    );
    const region = screen.getByRole("region", { name: "Verlauf" });
    expect(region.textContent).toContain(
      "Letzter Eintrag: Anna histórica (du)",
    );
    fireEvent.click(within(region).getByRole("button"));
    const rows = within(region).getAllByRole("listitem");
    expect(rows[0]?.textContent).toContain("Anna histórica (du)");
    expect(rows[1]?.textContent).toContain("Bruno histórico");
    expect(rows[1]?.textContent).not.toContain("(du)");
    expect(rows[2]?.textContent).toContain("System");
    expect(rows[3]?.textContent).toContain("Maria Schneider");
    expect(rows[2]?.querySelector("svg")).toBeNull();
    expect(rows[3]?.querySelector("svg")).toBeNull();
  });
  it("does not invent legacy/invalid attribution", () => {
    for (const actor of [
      undefined,
      { state: "CAPTURED", snapshot: null },
      {
        state: "CAPTURED",
        snapshot: { ...capturedMember().snapshot, actorColorAtTime: "invalid" },
      },
    ]) {
      const parsed = activityItemSchema.parse({
        ...activity("a", "ignored"),
        actor,
      });
      expect(parsed.actor?.state === "CAPTURED").toBe(false);
    }
  });
});
