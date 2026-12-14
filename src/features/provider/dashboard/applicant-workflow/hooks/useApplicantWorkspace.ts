"use client";
import { publishEmbeddedViewingProjection } from "@/features/viewing-workflow/snapshot/publish-workspace";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { withProviderOptions } from "@/features/provider/workspaces/request-scope";

import { useCallback, useEffect, useState } from "react";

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
    const controller = new AbortController();
    let active = true;
    let attentionController: AbortController | null = null;
    // Only successful HTTP observations may supersede this full request's
    // attention fields. Starting or failing a partial request is not evidence.
    let attentionObservation: ApplicantWorkspace | null = null;
    const isCurrent = (request: AbortController) =>
      active && !request.signal.aborted && !providerOptions?.signal?.aborted;
    const revokeAccess = () => {
      active = false;
      controller.abort();
      attentionController?.abort();
      setState({ status: "inaccessible" });
    };

    const unsubscribe = subscribeConversationAttention((notice) => {
      if (!isCurrent(controller)) return;
      // A full invalidation subsumes attention when events share a flush.
      if (
        noticeRefreshesApplication(
          notice,
          applicationId,
          viewingOwner?.cachedViewingListingId(applicationId) ?? null,
        )
      ) {
        reload();
        return;
      }
      if (!noticeRefreshesWorkspaceAttention(notice, applicationId)) return;

      attentionController?.abort();
      const request = new AbortController();
      attentionController = request;
      void getApplicantWorkspace(
        applicationId,
        withProviderOptions(providerOptions, { signal: request.signal }),
      )
        .then((workspace) => {
          if (!isCurrent(request)) return;
          attentionObservation = workspace;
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
          if (!isCurrent(request)) return;
          if (error instanceof WorkspaceInaccessibleError) revokeAccess();
        });
    });

    // Each full refresh owns its subscription and partial requests. Cleanup
    // aborts older partial work even if its transport resolves after abort.
    void getApplicantWorkspace(
      applicationId,
      withProviderOptions(providerOptions, { signal: controller.signal }),
    )
      .then((workspace) => {
        if (!isCurrent(controller)) return;
        if (viewingOwner)
          publishEmbeddedViewingProjection(
            applicationId,
            workspace,
            "provider",
            viewingOwner,
          );
        setState({
          status: "ready",
          workspace: attentionObservation
            ? mergeWorkspaceAttentionFields(workspace, attentionObservation)
            : workspace,
        });
      })
      .catch((error: unknown) => {
        if (!isCurrent(controller)) return;
        if (error instanceof ApiError && error.kind === "cancelled") return;
        if (error instanceof WorkspaceInaccessibleError) {
          revokeAccess();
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
      unsubscribe();
      controller.abort();
      attentionController?.abort();
    };
  }, [
    applicationId,
    reloadKey,
    providerOptions,
    reload,
    scopeKey,
    viewingOwner,
  ]);

  return { state, reload };
}
