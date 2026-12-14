import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAuthRequiredError, recoverRealtimeSession } from "./session-guard";
import { getCurrentUser } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { invalidateCurrentUser } from "@/lib/api/use-current-user";
import { clearGlobalAttention } from "@/lib/attention/hooks/use-global-attention";
import {
  getRealtimeEpoch,
  resumeRealtimeConnection,
  pauseRealtimeReconnection,
} from "./client";
import { readCurrentWorkspace } from "@/features/provider/workspaces/api";
import {
  getProviderRealtimeBinding,
  requestProviderWorkspaceRebootstrap,
} from "@/features/provider/workspaces/realtime-scope";
import { current } from "@/features/provider/workspaces/testing/workspace-fixture";

vi.mock("@/lib/api/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/api/use-current-user", () => ({
  invalidateCurrentUser: vi.fn(),
}));
vi.mock("@/lib/attention/hooks/use-global-attention", () => ({
  clearGlobalAttention: vi.fn(),
}));
vi.mock("./client", () => ({
  getRealtimeEpoch: vi.fn(),
  resumeRealtimeConnection: vi.fn(),
  pauseRealtimeReconnection: vi.fn(),
}));

vi.mock("@/features/provider/workspaces/api", () => ({
  readCurrentWorkspace: vi.fn(),
}));
vi.mock("@/features/provider/workspaces/realtime-scope", () => ({
  getProviderRealtimeBinding: vi.fn(),
  requestProviderWorkspaceRebootstrap: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());

it("ignores an old session's 401 and checks a new session independently", async () => {
  let rejectOld!: (error: Error) => void;
  const oldResponse = new Promise<never>((_, reject) => {
    rejectOld = reject;
  });
  vi.mocked(getRealtimeEpoch).mockReturnValue(1);
  vi.mocked(getCurrentUser)
    .mockReturnValueOnce(oldResponse)
    .mockResolvedValueOnce({
      id: "new-user",
      name: "New",
      email: "new@example.com",
      role: "applicant",
      providerType: null,
      companyName: null,
    });
  const oldRecovery = recoverRealtimeSession("applicant");
  vi.mocked(getRealtimeEpoch).mockReturnValue(2);
  const newRecovery = recoverRealtimeSession("applicant");
  expect(getCurrentUser).toHaveBeenCalledTimes(2);
  await newRecovery;
  expect(resumeRealtimeConnection).toHaveBeenCalledTimes(1);
  rejectOld(new ApiError(401, "Unauthorized", "http"));
  await oldRecovery;
  expect(clearGlobalAttention).not.toHaveBeenCalled();
  expect(invalidateCurrentUser).not.toHaveBeenCalled();
});

describe("isAuthRequiredError", () => {
  it("matches only the stable auth code", () => {
    expect(isAuthRequiredError({ data: { code: "AUTH_REQUIRED" } })).toBe(true);
    expect(isAuthRequiredError({ data: { code: "OTHER" } })).toBe(false);
    expect(isAuthRequiredError({ message: "AUTH_REQUIRED" })).toBe(false);
    expect(isAuthRequiredError({ data: "AUTH_REQUIRED" })).toBe(false);
    expect(isAuthRequiredError(null)).toBe(false);
  });
});

describe("Provider recovery authority", () => {
  beforeEach(() => {
    vi.mocked(getRealtimeEpoch).mockReturnValue(10);
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "provider",
      name: "Provider",
      email: "provider@example.invalid",
      role: "provider",
      providerType: "company",
      companyName: "Example",
    });
    const workspace = current();
    vi.mocked(getProviderRealtimeBinding).mockReturnValue({
      workspaceId: workspace.workspace.id,
      membershipId: workspace.membership.id,
    });
    vi.mocked(readCurrentWorkspace).mockResolvedValue(workspace);
  });
  it("revalidates the selected workspace before resuming", async () => {
    await recoverRealtimeSession("provider");
    expect(readCurrentWorkspace).toHaveBeenCalledOnce();
    expect(resumeRealtimeConnection).toHaveBeenCalledOnce();
  });
  it.each([403, 404])(
    "rebootstraps revoked membership on HTTP %s",
    async (status) => {
      vi.mocked(readCurrentWorkspace).mockRejectedValue(
        new ApiError(status, "Unavailable", "http"),
      );
      await recoverRealtimeSession("provider");
      expect(pauseRealtimeReconnection).toHaveBeenCalledOnce();
      expect(requestProviderWorkspaceRebootstrap).toHaveBeenCalledOnce();
      expect(resumeRealtimeConnection).not.toHaveBeenCalled();
    },
  );
  it("stays paused when workspace authority cannot be confirmed", async () => {
    vi.mocked(readCurrentWorkspace).mockRejectedValue(new Error("offline"));
    await recoverRealtimeSession("provider");
    expect(resumeRealtimeConnection).not.toHaveBeenCalled();
    expect(requestProviderWorkspaceRebootstrap).not.toHaveBeenCalled();
  });
  it("ignores a delayed workspace confirmation after the connection epoch changes", async () => {
    let resolve!: (value: ReturnType<typeof current>) => void;
    const delayed = new Promise<ReturnType<typeof current>>((done) => {
      resolve = done;
    });
    vi.mocked(readCurrentWorkspace).mockReturnValue(delayed);
    const recovery = recoverRealtimeSession("provider");
    await vi.waitFor(() => expect(readCurrentWorkspace).toHaveBeenCalledOnce());
    vi.mocked(getRealtimeEpoch).mockReturnValue(11);
    resolve(current());
    await recovery;
    expect(resumeRealtimeConnection).not.toHaveBeenCalled();
  });
});
