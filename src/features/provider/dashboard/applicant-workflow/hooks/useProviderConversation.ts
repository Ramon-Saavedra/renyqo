"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { invalidateGlobalAttention } from "@/lib/attention/hooks/use-global-attention";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { withProviderOptions } from "@/features/provider/workspaces/request-scope";
import {
  acknowledgeConversation,
  collectConversation,
  getConversationHistory,
  sendConversationMessage,
  type ConversationHistory,
} from "../api/conversation";
import { acknowledgementCutoff } from "../conversation-read-progress";
import { applicantWorkflowCopy } from "../copy";
import { useProviderConversationRealtime } from "./useProviderConversationRealtime";

type Status = "idle" | "loading" | "ready" | "error";
type ActionResult = "done" | "busy" | "failed";
interface Options {
  applicationId: string;
  snapshotKey: string;
  canSend: boolean;
  lockRef: { current: boolean };
  onBusyChange: (busy: boolean) => void;
  reloadWorkspace: () => void;
}

export function useProviderConversation({
  applicationId,
  snapshotKey,
  canSend,
  lockRef,
  onBusyChange,
  reloadWorkspace,
}: Options) {
  const providerOptions = useOptionalProviderWorkspace()?.requestOptions;
  const [snapshot, setSnapshot] = useState<ConversationHistory | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenSnapshot, setSeenSnapshot] = useState(snapshotKey);
  const generation = useRef(0);
  const readController = useRef<AbortController | null>(null);
  const sendController = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const acknowledgedThrough = useRef(0);
  if (seenSnapshot !== snapshotKey) {
    setSeenSnapshot(snapshotKey);
    setStatus("idle");
  }
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      readController.current?.abort();
      sendController.current?.abort();
    };
  }, []);
  useLayoutEffect(() => {
    generation.current++;
    readController.current?.abort();
  }, [snapshotKey]);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    const options = withProviderOptions(providerOptions, {
      signal: controller.signal,
    });
    const current = () =>
      alive.current &&
      generation.current === request &&
      !controller.signal.aborted &&
      !providerOptions?.signal?.aborted;
    const load = () =>
      collectConversation((after) =>
        getConversationHistory(applicationId, after, options),
      );
    setStatus("loading");
    setError(null);
    try {
      const loaded = await load();
      if (!current()) return;
      setSnapshot(loaded);
      setStatus("ready");
      const through = acknowledgementCutoff(
        loaded,
        acknowledgedThrough.current,
      );
      if (through === null) return;
      try {
        const result = await acknowledgeConversation(
          applicationId,
          through,
          options,
        );
        if (!current()) return;
        acknowledgedThrough.current = Math.max(
          acknowledgedThrough.current,
          result.personalThroughSequence ?? through,
        );
        if (result.markedCount > 0) invalidateGlobalAttention("provider");
        const updated = await load();
        if (!current()) return;
        setSnapshot(updated);
        if (result.markedCount > 0) {
          reloadWorkspace();
        }
      } catch (failure) {
        if (current()) {
          if (
            failure instanceof ApiError &&
            [401, 403, 404].includes(failure.status)
          ) {
            setSnapshot(null);
            setStatus("error");
          }
          setError(applicantWorkflowCopy.messages.readError);
        }
      }
    } catch (failure) {
      if (!current()) return;
      if (
        failure instanceof ApiError &&
        [401, 403, 404].includes(failure.status)
      )
        setSnapshot(null);
      setStatus("error");
      setError(applicantWorkflowCopy.messages.loadError);
    }
  }, [applicationId, providerOptions, reloadWorkspace]);

  const ensureMessages = useCallback(
    (retry = false) => {
      if (
        status === "idle" ||
        (retry && (status === "error" || error !== null))
      )
        void refresh();
    },
    [status, error, refresh],
  );

  useProviderConversationRealtime({
    applicationId,
    active: status === "ready" || status === "loading",
    refresh,
  });

  const sendMessage = useCallback(
    async (body: string): Promise<ActionResult> => {
      const trimmed = body.trim();
      if (!trimmed || !canSend || lockRef.current) return "busy";
      lockRef.current = true;
      const controller = new AbortController();
      sendController.current = controller;
      const current = () =>
        alive.current &&
        !controller.signal.aborted &&
        !providerOptions?.signal?.aborted;
      setSending(true);
      onBusyChange(true);
      setError(null);
      try {
        await sendConversationMessage(
          applicationId,
          trimmed,
          withProviderOptions(providerOptions, { signal: controller.signal }),
        );
        if (!current()) return "failed";
        generation.current++;
        readController.current?.abort();
        setStatus("idle");
        reloadWorkspace();
        return "done";
      } catch (failure) {
        if (current()) {
          if (failure instanceof ApiError && failure.status === 409)
            reloadWorkspace();
          if (
            failure instanceof ApiError &&
            [401, 403, 404].includes(failure.status)
          )
            setSnapshot(null);
          setError(applicantWorkflowCopy.messages.sendError);
        }
        return "failed";
      } finally {
        if (current()) {
          lockRef.current = false;
          setSending(false);
          onBusyChange(false);
        }
      }
    },
    [
      applicationId,
      canSend,
      lockRef,
      providerOptions,
      reloadWorkspace,
      onBusyChange,
    ],
  );

  return {
    messages: snapshot?.messages ?? [],
    messagesStatus: status,
    snapshot,
    sending,
    error,
    ensureMessages,
    sendMessage,
  };
}
