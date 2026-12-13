"use client";
import { useOptionalProviderWorkspace } from "../workspaces/scope-context";
import type { MemberViewer } from "./adapters";

export function useMemberViewer(): MemberViewer | null {
  const scope = useOptionalProviderWorkspace();
  return scope
    ? {
        workspaceId: scope.current.workspace.id,
        membershipId: scope.current.membership.id,
      }
    : null;
}
