import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REALTIME_COALESCE_MS,
  resetRealtimeSchedules,
  scheduleConversationMessage,
  scheduleConversationSummary,
  scheduleListingApplicationsChanged,
  scheduleLifecycleChanged,
  scheduleRealtimeResync,
  scheduleViewingChanged,
} from "@/lib/realtime/attention";
import { WorkspaceInaccessibleError } from "../api/workspace";
import type * as workspaceApi from "../api/workspace";
import { createApplicantWorkspace } from "../testing/workspace-fixture";
import { useApplicantWorkspace } from "./useApplicantWorkspace";

import {
  current,
  deferred,
  scopeFor,
  workspaceB,
  WorkspaceFixture,
} from "@/features/provider/workspaces/testing/workspace-fixture";

const getApplicantWorkspace = vi.hoisted(() => vi.fn());

vi.mock("../api/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof workspaceApi>();
  return { ...actual, getApplicantWorkspace };
});

vi.mock("@/lib/attention/hooks/use-global-attention", () => ({
  invalidateGlobalAttention: vi.fn(),
  clearGlobalAttention: vi.fn(),
}));

describe("provider workspace realtime refresh", () => {
  beforeEach(() => {
    getApplicantWorkspace.mockReset();
    getApplicantWorkspace.mockResolvedValue(createApplicantWorkspace());
  });

  afterEach(() => {
    resetRealtimeSchedules();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("refreshes shared attention without a full workspace reload for message hints", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    expect(getApplicantWorkspace).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });
    expect(getApplicantWorkspace).toHaveBeenCalledTimes(2);
    expect(result.current.state.status).toBe("ready");

    scheduleConversationSummary("provider", "application-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });
    expect(getApplicantWorkspace).toHaveBeenCalledTimes(3);
    expect(result.current.state.status).toBe("ready");
  });

  it("reloads the open workspace for viewing hints", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    getApplicantWorkspace.mockClear();

    vi.useFakeTimers();
    scheduleViewingChanged("provider", "application-1", "listing-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });
    expect(getApplicantWorkspace).toHaveBeenCalledTimes(1);
    expect(result.current.state.status).toBe("ready");
  });

  it("drops the open workspace when the refetch is no longer authorized", async () => {
    window.history.replaceState(
      null,
      "",
      "/provider/applications/application-1?listingId=listing-1&section=messages",
    );
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    getApplicantWorkspace.mockRejectedValue(new WorkspaceInaccessibleError());

    vi.useFakeTimers();
    scheduleListingApplicationsChanged("provider", "listing-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });

    expect(result.current.state.status).toBe("inaccessible");
    expect(window.location.pathname).toBe(
      "/provider/applications/application-1",
    );
    expect(window.location.search).toBe(
      "?listingId=listing-1&section=messages",
    );
  });
  it("retains newer realtime attention when an older full reload finishes later", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    const full = deferred<ReturnType<typeof createApplicantWorkspace>>();
    const newer = createApplicantWorkspace();
    newer.attention.actionableUnreadMessageCount = 4;
    getApplicantWorkspace
      .mockReturnValueOnce(full.promise)
      .mockResolvedValueOnce(newer);
    act(() => result.current.reload());
    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });
    const older = createApplicantWorkspace();
    older.attention.actionableUnreadMessageCount = 1;
    older.documentsSummary.counts.reviewRequiredCount = 7;
    await act(async () => {
      full.resolve(older);
    });
    const state = result.current.state;
    if (state.status !== "ready") throw new Error("Workspace not ready");
    expect(state.workspace.attention.actionableUnreadMessageCount).toBe(4);
    expect(state.workspace.documentsSummary.counts.reviewRequiredCount).toBe(7);
  });

  async function flushRealtime() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    });
  }

  function workspaceWith(unread: number, documents = 0) {
    const workspace = createApplicantWorkspace();
    workspace.attention.actionableUnreadMessageCount = unread;
    workspace.documentsSummary.counts.reviewRequiredCount = documents;
    workspace.viewingSummary.canPropose = documents > 0;
    workspace.activityPreview.hasMore = documents > 0;
    return workspace;
  }

  for (const event of ["viewing", "lifecycle", "resync"] as const) {
    it.each(["message-first", "message-last"])(
      `prioritizes full workspace for message + ${event} (%s)`,
      async (order) => {
        const { result } = renderHook(() =>
          useApplicantWorkspace("application-1"),
        );
        await waitFor(() => expect(result.current.state.status).toBe("ready"));
        getApplicantWorkspace.mockResolvedValueOnce(workspaceWith(3, 7));
        vi.useFakeTimers();
        const scheduleFull = () => {
          if (event === "viewing")
            scheduleViewingChanged("provider", "application-1", "listing-1");
          else if (event === "lifecycle")
            scheduleLifecycleChanged("provider", "application-1", "listing-1");
          else scheduleRealtimeResync("provider");
        };
        if (order === "message-first")
          scheduleConversationMessage("provider", "application-1");
        scheduleFull();
        if (order === "message-last")
          scheduleConversationMessage("provider", "application-1");
        await flushRealtime();
        expect(getApplicantWorkspace).toHaveBeenCalledTimes(2);
        const state = result.current.state;
        if (state.status !== "ready") throw new Error("Workspace not ready");
        expect(
          state.workspace.documentsSummary.counts.reviewRequiredCount,
        ).toBe(7);
        expect(state.workspace.viewingSummary.canPropose).toBe(true);
        expect(state.workspace.activityPreview.hasMore).toBe(true);
        expect(state.workspace.attention.actionableUnreadMessageCount).toBe(3);
      },
    );
  }

  it("ignores an older attention response after a newer full response", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    const attention = deferred<ReturnType<typeof createApplicantWorkspace>>();
    getApplicantWorkspace
      .mockReturnValueOnce(attention.promise)
      .mockResolvedValueOnce(workspaceWith(5, 7));
    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    await flushRealtime();
    const signal = getApplicantWorkspace.mock.calls[1]?.[1]
      ?.signal as AbortSignal;
    await act(async () => result.current.reload());
    await act(async () => attention.resolve(workspaceWith(1)));
    const state = result.current.state;
    if (state.status !== "ready") throw new Error("Workspace not ready");
    expect(state.workspace.attention.actionableUnreadMessageCount).toBe(5);
    expect(signal?.aborted).toBe(true);
  });

  it.each(["pending", "failed"])(
    "does not preserve stale attention just because a newer request is %s",
    async (outcome) => {
      const { result } = renderHook(() =>
        useApplicantWorkspace("application-1"),
      );
      await waitFor(() => expect(result.current.state.status).toBe("ready"));
      const full = deferred<ReturnType<typeof createApplicantWorkspace>>();
      const attention = deferred<ReturnType<typeof createApplicantWorkspace>>();
      getApplicantWorkspace
        .mockReturnValueOnce(full.promise)
        .mockReturnValueOnce(attention.promise);
      act(() => result.current.reload());
      vi.useFakeTimers();
      scheduleConversationMessage("provider", "application-1");
      await flushRealtime();
      if (outcome === "failed")
        await act(async () => attention.reject(new Error("Offline")));
      await act(async () => full.resolve(workspaceWith(5, 7)));
      const state = result.current.state;
      if (state.status !== "ready") throw new Error("Workspace not ready");
      expect(state.workspace.attention.actionableUnreadMessageCount).toBe(5);
      expect(state.workspace.documentsSummary.counts.reviewRequiredCount).toBe(
        7,
      );
      if (outcome === "pending") {
        await act(async () => attention.resolve(workspaceWith(6)));
        const updated = result.current.state;
        if (updated.status !== "ready") throw new Error("Workspace not ready");
        expect(updated.workspace.attention.actionableUnreadMessageCount).toBe(
          6,
        );
      }
    },
  );

  it("ordinary D1 keeps document and activity snapshot references stable", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    const initial = result.current.state;
    if (initial.status !== "ready") throw new Error("Workspace not ready");
    const fresh = workspaceWith(3, 7);
    fresh.asOf = "2026-12-14T12:00:00.000Z";
    getApplicantWorkspace.mockResolvedValueOnce(fresh);
    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    scheduleConversationMessage("provider", "application-1");
    await flushRealtime();
    expect(getApplicantWorkspace).toHaveBeenCalledTimes(2);
    const state = result.current.state;
    if (state.status !== "ready") throw new Error("Workspace not ready");
    expect(state.workspace.attention.actionableUnreadMessageCount).toBe(3);
    expect(state.workspace.asOf).toBe(initial.workspace.asOf);
    expect(state.workspace.documentsSummary).toBe(
      initial.workspace.documentsSummary,
    );
    expect(state.workspace.activityPreview).toBe(
      initial.workspace.activityPreview,
    );
    expect(state.workspace.viewingSummary).toBe(
      initial.workspace.viewingSummary,
    );
  });

  it.each(["full", "attention"])(
    "revocation from %s prevents the other pending response from restoring access",
    async (source) => {
      const { result } = renderHook(() =>
        useApplicantWorkspace("application-1"),
      );
      await waitFor(() => expect(result.current.state.status).toBe("ready"));
      const full = deferred<ReturnType<typeof createApplicantWorkspace>>();
      const attention = deferred<ReturnType<typeof createApplicantWorkspace>>();
      getApplicantWorkspace
        .mockReturnValueOnce(full.promise)
        .mockReturnValueOnce(attention.promise);
      act(() => result.current.reload());
      vi.useFakeTimers();
      scheduleConversationMessage("provider", "application-1");
      await flushRealtime();
      const rejected = source === "full" ? full : attention;
      const stale = source === "full" ? attention : full;
      await act(async () => rejected.reject(new WorkspaceInaccessibleError()));
      expect(result.current.state.status).toBe("inaccessible");
      await act(async () => stale.resolve(workspaceWith(9, 7)));
      expect(result.current.state.status).toBe("inaccessible");
      expect(getApplicantWorkspace.mock.calls[1]?.[1]?.signal?.aborted).toBe(
        true,
      );
      expect(getApplicantWorkspace.mock.calls[2]?.[1]?.signal?.aborted).toBe(
        true,
      );
    },
  );

  it("cancels the superseded partial request and applies only the latest observation", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    const old = deferred<ReturnType<typeof createApplicantWorkspace>>();
    getApplicantWorkspace
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(workspaceWith(5));
    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    await flushRealtime();
    const signal = getApplicantWorkspace.mock.calls[1]?.[1]
      ?.signal as AbortSignal;
    scheduleConversationMessage("provider", "application-1");
    await flushRealtime();
    await act(async () => old.resolve(workspaceWith(1)));
    const state = result.current.state;
    if (state.status !== "ready") throw new Error("Workspace not ready");
    expect(state.workspace.attention.actionableUnreadMessageCount).toBe(5);
    expect(signal?.aborted).toBe(true);
  });

  it.each(["application", "scope", "unmount", "logout"])(
    "isolates pending full and attention requests on %s",
    async (change) => {
      let scope = scopeFor();
      const session = new AbortController();
      scope = {
        ...scope,
        requestOptions: { ...scope.requestOptions, signal: session.signal },
      };
      const wrapper = ({ children }: { children: ReactNode }) => (
        <WorkspaceFixture scope={scope}>{children}</WorkspaceFixture>
      );
      const { result, rerender, unmount } = renderHook(
        ({ id }) => useApplicantWorkspace(id),
        { initialProps: { id: "application-1" }, wrapper },
      );
      await waitFor(() => expect(result.current.state.status).toBe("ready"));
      const full = deferred<ReturnType<typeof createApplicantWorkspace>>();
      const attention = deferred<ReturnType<typeof createApplicantWorkspace>>();
      getApplicantWorkspace
        .mockReturnValueOnce(full.promise)
        .mockReturnValueOnce(attention.promise);
      act(() => result.current.reload());
      vi.useFakeTimers();
      scheduleConversationMessage("provider", "application-1");
      await flushRealtime();
      const signals = getApplicantWorkspace.mock.calls
        .slice(1, 3)
        .map((call) => call[1].signal as AbortSignal);
      if (change === "unmount") unmount();
      else if (change === "logout") session.abort();
      else {
        const fresh = createApplicantWorkspace(
          change === "application" ? "application-2" : "application-1",
          "New workspace",
        );
        getApplicantWorkspace.mockResolvedValueOnce(fresh);
        if (change === "scope") scope = scopeFor(current(workspaceB));
        await act(async () => rerender({ id: fresh.application.id }));
      }
      await act(async () => {
        full.resolve(workspaceWith(8, 7));
        attention.resolve(workspaceWith(9));
      });
      expect(signals.every((signal) => signal.aborted)).toBe(true);
      if (change === "scope" || change === "application") {
        const state = result.current.state;
        if (state.status !== "ready") throw new Error("Workspace not ready");
        expect(state.workspace.applicant.name).toBe("New workspace");
        expect(state.workspace.attention.actionableUnreadMessageCount).toBe(0);
      } else if (change === "logout") {
        const state = result.current.state;
        if (state.status !== "ready") throw new Error("Workspace not ready");
        expect(state.workspace.attention.actionableUnreadMessageCount).toBe(0);
      }
    },
  );

  it.each(["pending", "failed"])(
    "keeps a successful later observation even if another attention request is %s",
    async (outcome) => {
      const { result } = renderHook(() =>
        useApplicantWorkspace("application-1"),
      );
      await waitFor(() => expect(result.current.state.status).toBe("ready"));
      const full = deferred<ReturnType<typeof createApplicantWorkspace>>();
      const next = deferred<ReturnType<typeof createApplicantWorkspace>>();
      getApplicantWorkspace
        .mockReturnValueOnce(full.promise)
        .mockResolvedValueOnce(workspaceWith(4))
        .mockReturnValueOnce(next.promise);
      act(() => result.current.reload());
      vi.useFakeTimers();
      scheduleConversationMessage("provider", "application-1");
      await flushRealtime();
      scheduleConversationMessage("provider", "application-1");
      await flushRealtime();
      if (outcome === "failed")
        await act(async () => next.reject(new Error("Offline")));
      await act(async () => full.resolve(workspaceWith(1, 7)));
      const state = result.current.state;
      if (state.status !== "ready") throw new Error("Workspace not ready");
      expect(state.workspace.attention.actionableUnreadMessageCount).toBe(4);
      expect(state.workspace.documentsSummary.counts.reviewRequiredCount).toBe(
        7,
      );
    },
  );

  it("ignores a superseded attention denial after a new full refresh succeeds", async () => {
    const { result } = renderHook(() => useApplicantWorkspace("application-1"));
    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    const attention = deferred<ReturnType<typeof createApplicantWorkspace>>();
    getApplicantWorkspace
      .mockReturnValueOnce(attention.promise)
      .mockResolvedValueOnce(workspaceWith(5, 7));
    vi.useFakeTimers();
    scheduleConversationMessage("provider", "application-1");
    await flushRealtime();
    await act(async () => result.current.reload());
    await act(async () => attention.reject(new WorkspaceInaccessibleError()));
    const state = result.current.state;
    if (state.status !== "ready") throw new Error("Workspace not ready");
    expect(state.workspace.attention.actionableUnreadMessageCount).toBe(5);
  });
});
