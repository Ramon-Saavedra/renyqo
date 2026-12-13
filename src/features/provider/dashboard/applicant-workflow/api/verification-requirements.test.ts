import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet } from "@/lib/api/client";
import { listVerificationRequirements } from "./verification-requirements";
import { capturedMember, at } from "../testing/conversation-fixture";
vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn() }));
const decision = {
  id: "decision",
  outcome: "WAIVED",
  decidedAt: at,
  actorUserId: "internal",
  actor: capturedMember(),
};
const row = { id: "request", round: 2, decision };
function page(items: unknown[], nextCursor: string | null = null) {
  return {
    items,
    pagination: { limit: 100, hasMore: nextCursor !== null, nextCursor },
  };
}
describe("verification request metadata batch", () => {
  beforeEach(() => vi.clearAllMocks());
  it("uses one existing resource batch, not a member/document lookup", async () => {
    vi.mocked(apiGet).mockResolvedValue(
      page([row, { ...row, id: "second" }, { ...row, id: "third" }]),
    );
    const options = { headers: { "x-workspace-id": "selected" } };
    const result = await listVerificationRequirements("application", options);
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet).toHaveBeenCalledWith(
      "/api/v1/provider/applications/application/verification-requirements?limit=100&lifecycleState=ALL",
      options,
    );
    expect(result).toHaveLength(3);
    expect(result[0]?.decision?.actor).toEqual(decision.actor);
    expect(result[0]?.decision).not.toHaveProperty("actorUserId");
  });
  it("loads subsequent pages once and deduplicates requirements without replacing earlier evidence", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(page([row], "next"))
      .mockResolvedValueOnce(
        page([
          { ...row, round: 99 },
          { ...row, id: "second" },
        ]),
      );
    const result = await listVerificationRequirements("application");
    expect(result.map((r) => [r.id, r.round])).toEqual([
      ["request", 2],
      ["second", 2],
    ]);
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(vi.mocked(apiGet).mock.calls[1]?.[0]).toContain("cursor=next");
  });
  it.each([
    undefined,
    null,
    { state: "SYSTEM" },
    { state: "APPLICANT" },
    { state: "CAPTURED", snapshot: { snapshotVersion: 2 } },
  ])("keeps missing/malformed actors unavailable (%j)", async (actor) => {
    vi.mocked(apiGet).mockResolvedValue(
      page([{ ...row, decision: { ...decision, actor } }]),
    );
    expect(
      (await listVerificationRequirements("app"))[0]?.decision?.actor,
    ).toEqual({ state: "UNAVAILABLE", snapshot: null });
  });
  it("preserves legacy evidence and does not fabricate an outcome from acknowledgement", async () => {
    vi.mocked(apiGet).mockResolvedValue(
      page([
        {
          ...row,
          decision: {
            ...decision,
            actor: { state: "LEGACY_UNSNAPSHOTTED", snapshot: null },
          },
        },
        { id: "no-decision", round: 1, decision: null },
        {
          id: "invalid",
          round: 1,
          decision: { ...decision, outcome: "REVIEWED" },
        },
      ]),
    );
    const result = await listVerificationRequirements("app");
    expect(result[0]?.decision?.actor.state).toBe("LEGACY_UNSNAPSHOTTED");
    expect(result[1]?.decision).toBeNull();
    expect(result[2]?.decision).toBeNull();
  });
  it("rejects repeating/missing cursors and invalid round metadata", async () => {
    vi.mocked(apiGet).mockResolvedValue(page([row], "cycle"));
    await expect(listVerificationRequirements("app")).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(2);
    vi.mocked(apiGet).mockResolvedValue({
      items: [row],
      pagination: { limit: 100, hasMore: true, nextCursor: null },
    });
    await expect(listVerificationRequirements("app")).rejects.toThrow();
    vi.mocked(apiGet).mockResolvedValue(page([{ ...row, round: 0 }]));
    await expect(listVerificationRequirements("app")).rejects.toThrow();
  });
  it("does not start a batch after disposal or retry authorization/network failures", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      listVerificationRequirements("app", { signal: controller.signal }),
    ).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
    vi.mocked(apiGet).mockRejectedValue(new Error("denied"));
    await expect(listVerificationRequirements("app")).rejects.toThrow("denied");
    expect(apiGet).toHaveBeenCalledTimes(1);
  });
});
