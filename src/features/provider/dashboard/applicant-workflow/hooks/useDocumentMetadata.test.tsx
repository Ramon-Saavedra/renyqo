import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listDocumentRequests } from "../api/documents";
import { useDocumentMetadata } from "./useDocumentMetadata";
import {
  WorkspaceFixture,
  scopeFor,
  current,
  workspaceA,
  workspaceB,
  deferred,
} from "@/features/provider/workspaces/testing/workspace-fixture";
import type { DocumentRequestMetadata } from "../api/verification-requirements";
import { capturedMember, at } from "../testing/conversation-fixture";
vi.mock("../api/documents", () => ({ listDocumentRequests: vi.fn() }));
const row: DocumentRequestMetadata = {
  id: "request",
  round: 2,
  decision: {
    id: "decision",
    outcome: "WAIVED",
    decidedAt: at,
    actor: capturedMember(),
  },
};
describe("scoped document metadata", () => {
  beforeEach(() => vi.clearAllMocks());
  it("shares one load for round labels and decision attribution across documents", async () => {
    vi.mocked(listDocumentRequests).mockResolvedValue([
      row,
      { id: "second", round: 1 },
    ]);
    const scope = scopeFor();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorkspaceFixture scope={scope}>{children}</WorkspaceFixture>
    );
    const { result, rerender } = renderHook(
      () => useDocumentMetadata("app", "snapshot"),
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.documentRounds?.get("request")).toBe(2),
    );
    expect(result.current.documentDecisions?.get("request")).toEqual(
      row.decision,
    );
    expect(result.current.documentDecisions?.has("second")).toBe(false);
    rerender();
    expect(listDocumentRequests).toHaveBeenCalledTimes(1);
  });
  it("aborts and ignores a late previous application response", async () => {
    const old = deferred<readonly DocumentRequestMetadata[]>(),
      next = deferred<readonly DocumentRequestMetadata[]>();
    vi.mocked(listDocumentRequests)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(next.promise);
    const scope = scopeFor();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorkspaceFixture scope={scope}>{children}</WorkspaceFixture>
    );
    const { result, rerender } = renderHook(
      ({ id }) => useDocumentMetadata(id, "snapshot"),
      { wrapper, initialProps: { id: "old" } },
    );
    const oldSignal =
      vi.mocked(listDocumentRequests).mock.calls[0]?.[1]?.signal;
    rerender({ id: "next" });
    expect(result.current.documentDecisions).toBeNull();
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => old.resolve([row]));
    expect(result.current.documentDecisions).toBeNull();
    await act(async () => next.resolve([{ ...row, id: "next-request" }]));
    expect(result.current.documentDecisions?.has("request")).toBe(false);
    expect(result.current.documentDecisions?.has("next-request")).toBe(true);
  });
  it("clears metadata immediately on workspace/member changes and on read failure", async () => {
    let scope = scopeFor(current(workspaceA));
    vi.mocked(listDocumentRequests)
      .mockResolvedValueOnce([row])
      .mockRejectedValueOnce(new Error("revoked"));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <WorkspaceFixture scope={scope}>{children}</WorkspaceFixture>
    );
    const { result, rerender } = renderHook(
      () => useDocumentMetadata("app", "snapshot"),
      { wrapper },
    );
    await waitFor(() => expect(result.current.documentDecisions?.size).toBe(1));
    scope = scopeFor(current(workspaceB));
    rerender();
    expect(result.current.documentDecisions).toBeNull();
    await waitFor(() => expect(listDocumentRequests).toHaveBeenCalledTimes(2));
    expect(result.current.documentRounds).toBeNull();
  });
});
