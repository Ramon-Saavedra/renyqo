import { afterEach, describe, expect, it, vi } from "vitest";
import { createViewingSnapshotOwner } from "./owner";
import { subscribeViewingSnapshotSession } from "./session-refresh";
import { getProviderViewingWorkflow } from "../api/provider-workflow";
import {
  viewingProjection,
  viewingSnapshot,
  VIEWING_APPLICATION_ID as ID,
} from "./test-projection";
import {
  REALTIME_COALESCE_MS,
  resetRealtimeSchedules,
  scheduleViewingChanged,
} from "@/lib/realtime/attention";

vi.mock("../api/provider-workflow", () => ({
  getProviderViewingWorkflow: vi.fn(),
}));
vi.mock("@/lib/attention/hooks/use-global-attention", () => ({
  invalidateGlobalAttention: vi.fn(),
}));
const owners: ReturnType<typeof createViewingSnapshotOwner>[] = [];
afterEach(() => {
  for (const owner of owners.splice(0)) owner.dispose();
  resetRealtimeSchedules();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("workspace-owned viewing realtime subscriptions", () => {
  it("refetches once per owner, retains scoped options and removes stale listeners on disposal", async () => {
    const options = { headers: { "x-workspace-id": "workspace-a" } };
    const owner = createViewingSnapshotOwner(options);
    owners.push(owner);
    owner.publishViewingSnapshot(viewingProjection(), {
      side: "provider",
      source: "workspace",
      listingId: "listing-1",
      snapshot: null,
    });
    vi.mocked(getProviderViewingWorkflow).mockResolvedValue(viewingSnapshot());
    const first = subscribeViewingSnapshotSession(ID, vi.fn(), owner);
    const second = subscribeViewingSnapshotSession(ID, vi.fn(), owner);
    vi.useFakeTimers();
    scheduleViewingChanged("provider", ID, "listing-1");
    scheduleViewingChanged("provider", ID, "listing-1");
    await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    expect(getProviderViewingWorkflow).toHaveBeenCalledExactlyOnceWith(
      ID,
      options,
    );
    first();
    second();
    vi.mocked(getProviderViewingWorkflow).mockClear();
    scheduleViewingChanged("provider", ID, "listing-1");
    await vi.advanceTimersByTimeAsync(REALTIME_COALESCE_MS);
    expect(getProviderViewingWorkflow).not.toHaveBeenCalled();
  });
});
