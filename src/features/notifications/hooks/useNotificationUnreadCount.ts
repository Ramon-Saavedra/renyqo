"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import type { ApiRequestOptions } from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import { subscribeConversationAttention } from "@/lib/realtime/attention";
import { getNotificationUnreadCount } from "../api/notifications";

function scopedRequestOptions(
  role: "applicant" | "provider",
  scopeOptions: ApiRequestOptions | undefined,
): ApiRequestOptions | undefined {
  if (role === "provider") return scopeOptions;
  return undefined;
}

export function useNotificationUnreadCount(role: "applicant" | "provider") {
  const scope = useOptionalProviderWorkspace();
  const scopeKey = role === "provider" ? scope?.key : undefined;
  const requestOptions = scopedRequestOptions(role, scope?.requestOptions);
  const ready = role === "applicant" || requestOptions !== undefined;
  const [count, setCount] = useState<number | null>(null);
  const generation = useRef(0);
  const active = useRef(false);

  const refresh = useCallback((): Promise<void> => {
    if (!active.current || !ready) return Promise.resolve();
    const requestId = ++generation.current;
    const capturedScope = scopeKey;
    return getNotificationUnreadCount(requestOptions)
      .then((result) => {
        if (!active.current || generation.current !== requestId) return;
        if (role === "provider" && capturedScope !== scopeKey) return;
        setCount(result.unreadCount);
      })
      .catch((error: unknown) => {
        if (!active.current || generation.current !== requestId) return;
        if (role === "provider" && capturedScope !== scopeKey) return;
        if (
          role === "provider" &&
          error instanceof ApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          setCount(null);
        }
      });
  }, [ready, requestOptions, role, scopeKey]);

  useEffect(() => {
    active.current = true;
    generation.current += 1;
    if (!ready) {
      return () => {
        active.current = false;
      };
    }
    void refresh();
    const unsubscribe = subscribeConversationAttention((notice) => {
      if (notice.refreshNotifications) void refresh();
    });
    return () => {
      active.current = false;
      generation.current += 1;
      unsubscribe();
    };
  }, [ready, refresh, scopeKey]);

  return { count: ready ? count : null, refresh };
}
