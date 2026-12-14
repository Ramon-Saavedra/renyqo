"use client";
import { publishEmbeddedViewingProjection } from "@/features/viewing-workflow/snapshot/publish-workspace";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { withProviderOptions } from "@/features/provider/workspaces/request-scope";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  noticeRefreshesApplication,
  noticeRefreshesWorkspaceAttention,
  subscribeConversationAttention,
} from "@/lib/realtime/attention";
import { ApiError } from "@/lib/api/client";
import {
  getApplicantWorkspace,
  WorkspaceContractError,
  WorkspaceInaccessibleError,
  type ApplicantWorkspace,
} from "../api/workspace";
import { mergeWorkspaceAttentionFields } from "../workspace-attention-merge";

export type WorkspaceLoadState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly workspace: ApplicantWorkspace }
  | { readonly status: "error"; readonly reason: "request" | "contract" }
  | { readonly status: "inaccessible" };

export function useApplicantWorkspace(applicationId: string): {
  readonly state: WorkspaceLoadState;
  readonly reload: () => void;
} {
  const scope = useOptionalProviderWorkspace();
  const providerOptions = scope?.requestOptions;
  const scopeKey = scope?.key ?? null;
  const viewingOwner = scope?.viewingOwner;
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<WorkspaceLoadState>({ status: "loading" });
  const [trackedApplicationId, setTrackedApplicationId] =
    useState(applicationId);
  const attentionGeneration = useRef(0);

  if (trackedApplicationId !== applicationId) {
    setTrackedApplicationId(applicationId);
    setState({ status: "loading" });
  }

  const reload = useCallback(() => {
    setState((current) =>
      current.status === "ready" ? current : { status: "loading" },
    );
    setReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    attentionGeneration.current += 1;
  }, [applicationId, scopeKey]);

  useEffect(() => {
    return subscribeConversationAttention((notice) => {
      if (noticeRefreshesWorkspaceAttention(notice, applicationId)) {
        const requestId = ++attentionGeneration.current;
        const capturedScope = scopeKey;
        void getApplicantWorkspace(
          applicationId,
          withProviderOptions(providerOptions),
        )
          .then((workspace) => {
            if (requestId !== attentionGeneration.current) return;
            if (capturedScope !== scopeKey) return;
            setState((current) => {
              if (current.status !== "ready") return current;
              return {
                status: "ready",
                workspace: mergeWorkspaceAttentionFields(
                  current.workspace,
                  workspace,
                ),
              };
            });
          })
          .catch((error: unknown) => {
            if (requestId !== attentionGeneration.current) return;
            if (capturedScope !== scopeKey) return;
            if (error instanceof WorkspaceInaccessibleError) {
              setState({ status: "inaccessible" });
            }
          });
        return;
      }
      if (
        !noticeRefreshesApplication(
          notice,
          applicationId,
          viewingOwner?.cachedViewingListingId(applicationId) ?? null,
        )
      ) {
        return;
      }
      reload();
    });
  }, [applicationId, providerOptions, reload, scopeKey, viewingOwner]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const capturedScope = scopeKey;
    const capturedAttentionGeneration = attentionGeneration.current;

    void getApplicantWorkspace(
      applicationId,
      withProviderOptions(providerOptions, { signal: controller.signal }),
    )
      .then((workspace) => {
        if (!active || capturedScope !== scopeKey) return;
        if (viewingOwner)
          publishEmbeddedViewingProjection(
            applicationId,
            workspace,
            "provider",
            viewingOwner,
          );
        setState((current) => ({
          status: "ready",
          workspace:
            current.status === "ready" &&
            capturedAttentionGeneration !== attentionGeneration.current
              ? mergeWorkspaceAttentionFields(workspace, current.workspace)
              : workspace,
        }));
      })
      .catch((error: unknown) => {
        if (!active || capturedScope !== scopeKey) return;
        if (error instanceof ApiError && error.kind === "cancelled") return;
        if (error instanceof WorkspaceInaccessibleError) {
          setState({ status: "inaccessible" });
          return;
        }
        setState({
          status: "error",
          reason:
            error instanceof WorkspaceContractError ? "contract" : "request",
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [applicationId, reloadKey, providerOptions, scopeKey, viewingOwner]);

  return { state, reload };
}
