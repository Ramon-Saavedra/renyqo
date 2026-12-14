"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { withProviderOptions } from "@/features/provider/workspaces/request-scope";
import type { ApiRequestOptions } from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import { subscribeConversationAttention } from "@/lib/realtime/attention";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../api/notifications";
import {
  notificationMatchesScope,
  type NotificationCategory,
  type NotificationItem,
} from "../api/schema";

const PAGE_SIZE = 25;

interface NotificationCursor {
  readonly beforeCreatedAt: string;
  readonly beforeId: string;
}

function scopedRequestOptions(
  role: "applicant" | "provider",
  scopeOptions: ApiRequestOptions | undefined,
  request?: ApiRequestOptions,
): ApiRequestOptions | undefined {
  if (role === "provider") return withProviderOptions(scopeOptions, request);
  return request;
}

function filterItems(
  role: "applicant" | "provider",
  items: readonly NotificationItem[],
  workspaceId: string | undefined,
  membershipId: string | undefined,
): readonly NotificationItem[] {
  if (role === "applicant") {
    return items.filter((item) => !("workspaceId" in item));
  }
  if (!workspaceId || !membershipId) return [];
  return items.filter((item) =>
    notificationMatchesScope(item, workspaceId, membershipId),
  );
}

export function useNotificationList(
  role: "applicant" | "provider",
  enabled: boolean,
  category: NotificationCategory | null,
) {
  const scope = useOptionalProviderWorkspace();
  const scopeKey = role === "provider" ? scope?.key : undefined;
  const scopeRequestOptions = scope?.requestOptions;
  const workspaceId = scope?.current.workspace.id;
  const membershipId = scope?.current.membership.id;
  const ready =
    enabled && (role === "applicant" || scope?.requestOptions !== undefined);
  const [items, setItems] = useState<readonly NotificationItem[]>([]);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [cursor, setCursor] = useState<NotificationCursor | null>(null);
  const [requestStatus, setRequestStatus] = useState<
    "idle" | "ready" | "error"
  >("idle");
  const [settledCategory, setSettledCategory] = useState<
    NotificationCategory | null | undefined
  >(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const generation = useRef(0);
  const loadGeneration = useRef(0);

  const status =
    !ready || settledCategory !== category
      ? "loading"
      : requestStatus === "error"
        ? "error"
        : requestStatus === "ready"
          ? "ready"
          : "loading";

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!ready) return;
    return subscribeConversationAttention((notice) => {
      if (notice.refreshNotifications) reload();
    });
  }, [ready, reload]);

  useEffect(() => {
    if (!ready) return;
    const requestId = generation.current + 1;
    generation.current = requestId;
    const requestedCategory = category;
    const capturedScope = scopeKey;
    listNotifications(
      {
        limit: PAGE_SIZE,
        ...(category ? { category } : {}),
      },
      scopedRequestOptions(role, scopeRequestOptions),
    )
      .then((page) => {
        if (generation.current !== requestId) return;
        if (role === "provider" && capturedScope !== scopeKey) return;
        const filtered = filterItems(
          role,
          page.items,
          workspaceId,
          membershipId,
        );
        setItems(filtered);
        setAsOf(page.asOf);
        setCursor(page.nextCursor);
        setSettledCategory(requestedCategory);
        setRequestStatus("ready");
        setMoreError(false);
      })
      .catch((error: unknown) => {
        if (generation.current !== requestId) return;
        if (role === "provider" && capturedScope !== scopeKey) return;
        if (
          role === "provider" &&
          error instanceof ApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          setItems([]);
          setAsOf(null);
          setCursor(null);
        }
        setSettledCategory(requestedCategory);
        setRequestStatus("error");
      });
  }, [
    category,
    membershipId,
    ready,
    reloadKey,
    role,
    scopeRequestOptions,
    scopeKey,
    workspaceId,
  ]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore || !ready) return;
    const requestId = generation.current;
    const loadId = loadGeneration.current + 1;
    loadGeneration.current = loadId;
    const capturedScope = scopeKey;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const page = await listNotifications(
        {
          limit: PAGE_SIZE,
          ...(category ? { category } : {}),
          beforeCreatedAt: cursor.beforeCreatedAt,
          beforeId: cursor.beforeId,
        },
        scopedRequestOptions(role, scopeRequestOptions),
      );
      if (
        generation.current !== requestId ||
        loadGeneration.current !== loadId
      ) {
        return;
      }
      if (role === "provider" && capturedScope !== scopeKey) return;
      const filtered = filterItems(role, page.items, workspaceId, membershipId);
      setItems((current) => [...current, ...filtered]);
      setCursor(page.nextCursor);
    } catch {
      if (
        generation.current === requestId &&
        loadGeneration.current === loadId
      ) {
        setMoreError(true);
      }
    } finally {
      if (loadGeneration.current === loadId) setLoadingMore(false);
    }
  }, [
    category,
    cursor,
    loadingMore,
    membershipId,
    ready,
    role,
    scopeRequestOptions,
    scopeKey,
    workspaceId,
  ]);

  const markOne = useCallback(
    async (notificationId: string) => {
      setActionError(false);
      try {
        await markNotificationRead(
          notificationId,
          scopedRequestOptions(role, scopeRequestOptions),
        );
      } catch {
        setActionError(true);
      }
      reload();
    },
    [reload, role, scopeRequestOptions],
  );

  const markAll = useCallback(async () => {
    if (!ready || !asOf) return;
    setActionError(false);
    try {
      await markAllNotificationsRead(
        asOf,
        scopedRequestOptions(role, scopeRequestOptions),
      );
    } catch {
      setActionError(true);
    }
    reload();
  }, [asOf, ready, reload, role, scopeRequestOptions]);

  const visibleItems = ready ? items : [];
  const visibleAsOf = ready ? asOf : null;
  const visibleCursor = ready ? cursor : null;

  return {
    items: visibleItems,
    asOf: visibleAsOf,
    hasMore: visibleCursor !== null && status === "ready",
    status,
    loadingMore,
    moreError,
    actionError,
    reload,
    loadMore,
    markOne,
    markAll,
  };
}
