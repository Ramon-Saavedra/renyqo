"use client";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";

import { useApplicantReplyPermission } from "./hooks/useApplicantReplyPermission";
import { useProviderConversation } from "./hooks/useProviderConversation";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useCurrentUserRevision } from "@/lib/api/use-current-user";
import type {
  ConversationMessage,
  ConversationHistory,
} from "./api/conversation";
import type { ActivityPageItem } from "./api/activity";
import { useWorkflowActivity } from "./hooks/useWorkflowActivity";
import {
  createDocumentRequests,
  listDocumentRequests,
  openDocumentContent,
  requestDocumentReplacement,
  reviewDocument,
  cancelDocumentRequest,
  type DocumentRequestInput,
} from "./api/documents";
import { selectApplicationForRental } from "./api/select-tenant";
import {
  cancelViewing,
  completeViewing,
  markViewingNoShow,
  proposeViewing,
  rescheduleViewing,
} from "./api/viewings";
import type { ApplicantWorkspace } from "./api/workspace";
import { applicantWorkflowCopy } from "./copy";
import {
  samePayloadAttempt,
  viewingAttemptSignature,
  type IdempotentAttempt,
} from "./idempotent-attempt";
import {
  buildApplicantWorkflowModel,
  type ApplicantWorkflowModel,
  type WorkflowListingContext,
} from "./workflow-model";

type LoadStatus = "idle" | "loading" | "ready" | "error";
type ActionResult = "done" | "busy" | "failed";
type ActionArea = "messages" | "documents" | "viewing";

interface WorkflowSessionValue {
  readonly replyPermission: ReturnType<typeof useApplicantReplyPermission>;
  readonly model: ApplicantWorkflowModel;
  readonly messages: readonly ConversationMessage[];
  readonly messagesStatus: LoadStatus;
  readonly conversationSnapshot: ConversationHistory | null;
  readonly sending: boolean;
  readonly acting: boolean;
  readonly actionError: string | null;
  readonly actionArea: ActionArea | null;
  readonly selecting: boolean;
  readonly activityItems: readonly ActivityPageItem[];
  readonly activityCursor: string | null;
  readonly activityStatus: LoadStatus;
  readonly documentRounds: ReadonlyMap<string, number> | null;
  readonly ensureMessages: (retry?: boolean) => void;
  readonly sendMessage: (body: string) => Promise<ActionResult>;
  readonly requestDocuments: (
    inputs: readonly DocumentRequestInput[],
  ) => Promise<ActionResult>;
  readonly openDocument: (documentId: string) => Promise<ActionResult>;
  readonly review: (documentId: string) => Promise<ActionResult>;
  readonly replaceRequest: (requestId: string) => Promise<ActionResult>;
  readonly cancelling: boolean;
  readonly cancelRequest: (
    requestId: string,
  ) => Promise<"done" | "busy" | "failed">;
  readonly propose: (date: string, time: string) => Promise<ActionResult>;
  readonly reschedule: (date: string, time: string) => Promise<ActionResult>;
  readonly cancelCurrentViewing: () => Promise<ActionResult>;
  readonly completeCurrentViewing: () => Promise<ActionResult>;
  readonly markCurrentNoShow: () => Promise<ActionResult>;
  readonly showMoreActivity: () => Promise<void>;
  readonly expandActivity: () => void;
  readonly collapseActivity: () => void;
  readonly confirmSelectTenant: () => Promise<"done" | "busy" | "failed">;
  readonly reloadWorkspace: () => void;
}

const WorkflowSessionContext = createContext<WorkflowSessionValue | null>(null);

export function useOptionalWorkflowSession(): WorkflowSessionValue | null {
  return useContext(WorkflowSessionContext);
}

export function useWorkflowSession(): WorkflowSessionValue {
  const value = useOptionalWorkflowSession();
  if (!value) {
    throw new Error("Workflow session is missing");
  }
  return value;
}

interface WorkflowSessionProps {
  readonly workspace: ApplicantWorkspace;
  readonly listing: WorkflowListingContext;
  readonly reloadWorkspace: () => void;
  readonly onSelected?: (() => void) | undefined;
  readonly children: ReactNode;
}

export function WorkflowSession(props: WorkflowSessionProps) {
  const scope = useOptionalProviderWorkspace();
  const sessionRevision = useCurrentUserRevision();
  const identity = [
    scope?.key,
    scope?.current.membership.id,
    sessionRevision,
    props.workspace.application.id,
  ].join(":");
  return <ScopedWorkflowSession key={identity} {...props} />;
}

function ScopedWorkflowSession({
  workspace,
  listing,
  reloadWorkspace,
  onSelected,
  children,
}: WorkflowSessionProps) {
  const providerOptions = useOptionalProviderWorkspace()?.requestOptions;
  const model = useMemo(
    () => buildApplicantWorkflowModel(workspace, listing),
    [workspace, listing],
  );
  const replyPermission = useApplicantReplyPermission(
    workspace.application.id,
    reloadWorkspace,
  );
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionArea, setActionArea] = useState<ActionArea | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [documentRounds, setDocumentRounds] = useState<ReadonlyMap<
    string,
    number
  > | null>(null);
  const activity = useWorkflowActivity(model.applicationId, workspace.asOf);
  const actionLock = useRef(false);
  const messaging = useProviderConversation({
    applicationId: model.applicationId,
    snapshotKey: workspace.asOf,
    canSend: model.canSend,
    lockRef: actionLock,
    onBusyChange: setActing,
    reloadWorkspace,
  });
  const { messages, messagesStatus, sending } = messaging;
  const { ensureMessages: loadMessages, sendMessage: sendConversation } =
    messaging;
  const ensureMessages = useCallback(
    (retry = false) => {
      if (messagesStatus === "idle" || retry) {
        setActionError(null);
        setActionArea(null);
      }
      loadMessages(retry);
    },
    [loadMessages, messagesStatus],
  );
  const sendMessage = useCallback(
    (body: string) => {
      if (!body.trim() || !model.canSend || actionLock.current)
        return Promise.resolve<ActionResult>("busy");
      setActionError(null);
      setActionArea(null);
      return sendConversation(body);
    },
    [model.canSend, sendConversation],
  );
  const proposalAttempt = useRef<IdempotentAttempt | null>(null);
  const rescheduleAttempt = useRef<IdempotentAttempt | null>(null);
  useEffect(() => {
    let cancelled = false;
    void listDocumentRequests(workspace.application.id, providerOptions)
      .then((requests) => {
        if (cancelled) return;
        setDocumentRounds(
          new Map(requests.map((request) => [request.id, request.round])),
        );
      })
      .catch(() => {
        if (!cancelled) setDocumentRounds(null);
      });
    return () => {
      cancelled = true;
    };
  }, [workspace.application.id, workspace.asOf, providerOptions]);

  const runAction = useCallback(
    async (
      area: ActionArea,
      message: string,
      action: () => Promise<void>,
    ): Promise<ActionResult> => {
      if (actionLock.current) return "busy";
      actionLock.current = true;
      setActing(true);
      setActionError(null);
      setActionArea(area);
      try {
        await action();
        reloadWorkspace();
        setActionArea(null);
        return "done";
      } catch {
        setActionError(message);
        return "failed";
      } finally {
        actionLock.current = false;
        setActing(false);
      }
    },
    [reloadWorkspace],
  );

  const requestDocuments = useCallback(
    async (inputs: readonly DocumentRequestInput[]): Promise<ActionResult> => {
      if (inputs.length === 0) return "busy";
      return runAction(
        "documents",
        applicantWorkflowCopy.documents.requestError,
        () =>
          createDocumentRequests(model.applicationId, inputs, providerOptions),
      );
    },
    [model.applicationId, runAction, providerOptions],
  );

  const value = useMemo<WorkflowSessionValue>(
    () => ({
      replyPermission,
      model,
      messages,
      messagesStatus,
      sending,
      acting,
      actionError: actionError ?? messaging.error,
      actionArea: actionError
        ? actionArea
        : messaging.error
          ? "messages"
          : actionArea,
      conversationSnapshot: messaging.snapshot,
      selecting,
      cancelling,
      activityItems: activity.items,
      activityCursor: activity.cursor,
      activityStatus: activity.status,
      documentRounds,
      ensureMessages,
      sendMessage,
      requestDocuments,
      openDocument: (documentId) =>
        runAction("documents", applicantWorkflowCopy.documents.openError, () =>
          openDocumentContent(model.applicationId, documentId, providerOptions),
        ),
      review: (documentId) =>
        runAction(
          "documents",
          applicantWorkflowCopy.documents.reviewError,
          () =>
            reviewDocument(model.applicationId, documentId, providerOptions),
        ),
      replaceRequest: (requestId) =>
        runAction(
          "documents",
          applicantWorkflowCopy.documents.replaceError,
          () =>
            requestDocumentReplacement(
              model.applicationId,
              requestId,
              providerOptions,
            ),
        ),
      cancelRequest: async (requestId: string) => {
        if (actionLock.current) return "busy";
        actionLock.current = true;
        setCancelling(true);
        setActing(true);
        setActionError(null);
        setActionArea(null);
        try {
          await cancelDocumentRequest(
            model.applicationId,
            requestId,
            providerOptions,
          );
          reloadWorkspace();
          return "done";
        } catch {
          return "failed";
        } finally {
          actionLock.current = false;
          setCancelling(false);
          setActing(false);
        }
      },
      propose: async (date, time) => {
        const attempt = samePayloadAttempt(
          proposalAttempt.current,
          viewingAttemptSignature(null, date, time),
          () => crypto.randomUUID(),
        );
        proposalAttempt.current = attempt;
        const result = await runAction(
          "viewing",
          applicantWorkflowCopy.viewing.proposeError,
          () =>
            proposeViewing(
              model.applicationId,
              { date, time },
              attempt.key,
              providerOptions,
            ),
        );
        if (result === "done") proposalAttempt.current = null;
        return result;
      },
      reschedule: async (date, time) => {
        const viewingId = model.viewing?.viewingId;
        if (!viewingId) return "busy";
        const attempt = samePayloadAttempt(
          rescheduleAttempt.current,
          viewingAttemptSignature(viewingId, date, time),
          () => crypto.randomUUID(),
        );
        rescheduleAttempt.current = attempt;
        const result = await runAction(
          "viewing",
          applicantWorkflowCopy.viewing.rescheduleError,
          () =>
            rescheduleViewing(
              model.applicationId,
              viewingId,
              { date, time },
              attempt.key,
              providerOptions,
            ),
        );
        if (result === "done") rescheduleAttempt.current = null;
        return result;
      },
      cancelCurrentViewing: () => {
        const viewingId = model.viewing?.viewingId;
        if (!viewingId) return Promise.resolve("busy");
        return runAction(
          "viewing",
          applicantWorkflowCopy.viewing.cancelError,
          () => cancelViewing(model.applicationId, viewingId, providerOptions),
        );
      },
      completeCurrentViewing: () => {
        const viewingId = model.viewing?.viewingId;
        if (!viewingId) return Promise.resolve("busy");
        return runAction(
          "viewing",
          applicantWorkflowCopy.viewing.completeError,
          () =>
            completeViewing(model.applicationId, viewingId, providerOptions),
        );
      },
      markCurrentNoShow: () => {
        const viewingId = model.viewing?.viewingId;
        if (!viewingId) return Promise.resolve("busy");
        return runAction(
          "viewing",
          applicantWorkflowCopy.viewing.noShowError,
          () =>
            markViewingNoShow(model.applicationId, viewingId, providerOptions),
        );
      },
      showMoreActivity: () => {
        if (activity.status !== "loading") setActionError(null);
        return activity.showMore();
      },
      expandActivity: activity.expand,
      collapseActivity: activity.collapse,
      reloadWorkspace,
      confirmSelectTenant: async () => {
        if (!model.listing.id) return "failed";
        if (!model.canSelectForRental || actionLock.current) return "busy";
        actionLock.current = true;
        setSelecting(true);
        setActing(true);
        setActionError(null);
        setActionArea(null);
        try {
          await selectApplicationForRental(
            model.listing.id,
            model.applicationId,
            providerOptions,
          );
          reloadWorkspace();
          onSelected?.();
          return "done";
        } catch {
          return "failed";
        } finally {
          actionLock.current = false;
          setSelecting(false);
          setActing(false);
        }
      },
    }),
    [
      messaging.error,
      messaging.snapshot,
      replyPermission,
      actionArea,
      actionError,
      acting,
      activity,
      documentRounds,
      ensureMessages,
      messages,
      messagesStatus,
      model,
      onSelected,
      reloadWorkspace,
      requestDocuments,
      runAction,
      cancelling,
      selecting,
      sendMessage,
      sending,
      providerOptions,
    ],
  );

  return (
    <WorkflowSessionContext.Provider value={value}>
      {children}
    </WorkflowSessionContext.Provider>
  );
}
