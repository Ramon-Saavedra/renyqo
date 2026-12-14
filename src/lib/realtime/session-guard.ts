import { getCurrentUser } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { invalidateCurrentUser } from "@/lib/api/use-current-user";
import { clearGlobalAttention } from "@/lib/attention/hooks/use-global-attention";
import { readCurrentWorkspace } from "@/features/provider/workspaces/api";
import {
  getProviderRealtimeBinding,
  requestProviderWorkspaceRebootstrap,
} from "@/features/provider/workspaces/realtime-scope";
import { workspaceRequestOptions } from "@/features/provider/workspaces/request-scope";
import {
  getRealtimeEpoch,
  pauseRealtimeReconnection,
  resumeRealtimeConnection,
} from "./client";

function hasStringKey(
  value: object,
  key: string,
): value is Record<string, unknown> {
  return key in value;
}

function errorDataCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  if (!hasStringKey(error, "data")) return null;
  const data = error.data;
  if (typeof data !== "object" || data === null) return null;
  if (!hasStringKey(data, "code")) return null;
  return typeof data.code === "string" ? data.code : null;
}

export function isAuthRequiredError(error: unknown): boolean {
  return errorDataCode(error) === "AUTH_REQUIRED";
}

function isUnauthenticated(error: unknown): boolean {
  return (
    error instanceof ApiError && error.kind === "http" && error.status === 401
  );
}

function isWorkspaceUnavailable(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.kind === "http" &&
    [403, 404].includes(error.status)
  );
}

async function confirmProviderWorkspace(epoch: number): Promise<boolean> {
  const binding = getProviderRealtimeBinding();
  if (!binding) return false;
  const controller = new AbortController();
  try {
    const workspace = await readCurrentWorkspace(
      workspaceRequestOptions(binding.workspaceId, controller.signal),
    );
    if (epoch !== getRealtimeEpoch()) return false;
    return (
      workspace.workspace.id === binding.workspaceId &&
      workspace.membership.id === binding.membershipId
    );
  } catch (error: unknown) {
    if (epoch !== getRealtimeEpoch()) return false;
    if (isWorkspaceUnavailable(error)) {
      pauseRealtimeReconnection();
      requestProviderWorkspaceRebootstrap();
      return false;
    }
    return false;
  } finally {
    controller.abort();
  }
}

let confirmation: { epoch: number; promise: Promise<void> } | null = null;

export function recoverRealtimeSession(
  role: "applicant" | "provider",
): Promise<void> {
  const epoch = getRealtimeEpoch();
  if (confirmation?.epoch === epoch) return confirmation.promise;
  const request = { epoch, promise: Promise.resolve() };
  request.promise = confirmSession(epoch, role).finally(() => {
    if (confirmation === request) confirmation = null;
  });
  confirmation = request;
  return request.promise;
}

async function confirmSession(
  epoch: number,
  role: "applicant" | "provider",
): Promise<void> {
  try {
    await getCurrentUser();
  } catch (error: unknown) {
    if (epoch !== getRealtimeEpoch()) return;
    if (isUnauthenticated(error)) {
      clearGlobalAttention();
      invalidateCurrentUser();
    }
    return;
  }
  if (epoch !== getRealtimeEpoch()) return;
  if (role === "provider") {
    const allowed = await confirmProviderWorkspace(epoch);
    if (!allowed) return;
  }
  resumeRealtimeConnection();
}
