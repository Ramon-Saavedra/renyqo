"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { isRealtimeEnabled } from "@/lib/env";
import { useCurrentUser } from "@/lib/api/use-current-user";
import type { GlobalAttentionRole } from "@/lib/attention/global-attention";
import { normalizeRole } from "@/lib/normalize-role";
import {
  getProviderRealtimeBinding,
  subscribeProviderRealtimeBinding,
} from "@/features/provider/workspaces/realtime-scope";
import {
  scheduleConversationMessage,
  scheduleConversationSummary,
  scheduleLifecycleChanged,
  scheduleListingApplicationsChanged,
  scheduleMemberReviewChanged,
  scheduleNotificationsChanged,
  scheduleRealtimeResync,
  scheduleViewingChanged,
  resetRealtimeSchedules,
} from "@/lib/realtime/attention";
import {
  connectRealtime,
  disconnectRealtime,
  isRealtimeReconnectionPaused,
  pauseRealtimeReconnection,
  recordTransientHandshakeFailure,
} from "@/lib/realtime/client";
import { dispatchDomainEvent } from "@/lib/realtime/dispatcher";
import { acceptsDomainEvent } from "@/lib/realtime/envelope-guard";
import { parseDomainEvent } from "@/lib/realtime/event-schema";
import {
  isAuthRequiredError,
  recoverRealtimeSession,
} from "@/lib/realtime/session-guard";
import { installBrowserRealtimeE2eBridge } from "@/lib/realtime/browser-e2e-bridge";

interface RealtimeProviderProps {
  readonly children: ReactNode;
}

export function RealtimeProvider({ children }: RealtimeProviderProps) {
  const { user, loading, error } = useCurrentUser();
  const userId = user?.id ?? null;
  const role = normalizeRole(user?.role);
  const providerBinding = useSyncExternalStore(
    subscribeProviderRealtimeBinding,
    getProviderRealtimeBinding,
    () => null,
  );
  const providerReady =
    role === "provider" &&
    providerBinding !== null &&
    providerBinding.workspaceId.length > 0;
  const enabled =
    isRealtimeEnabled() &&
    !loading &&
    !error &&
    user !== null &&
    userId !== null &&
    (role === "applicant" || providerReady);
  const connectKey =
    role === "provider"
      ? `${userId}:${providerBinding?.workspaceId ?? ""}:${providerBinding?.membershipId ?? ""}`
      : userId;
  const roleRef = useRef<GlobalAttentionRole | null>(role);
  const userIdRef = useRef<string | null>(userId);
  useEffect(() => {
    roleRef.current = role;
    userIdRef.current = userId;
    installBrowserRealtimeE2eBridge();
  }, [role, userId]);

  useEffect(() => {
    if (!enabled) {
      resetRealtimeSchedules();
      disconnectRealtime();
      return;
    }

    const activeRole = role === "provider" ? "provider" : "applicant";
    connectRealtime(
      {
        onDomainEvent: (payload) => {
          const currentRole = roleRef.current;
          if (!currentRole) return;
          const event = parseDomainEvent(payload);
          if (!event || !acceptsDomainEvent(event, currentRole)) return;
          dispatchDomainEvent(event, {
            message: (applicationId) =>
              scheduleConversationMessage(currentRole, applicationId),
            summary: (applicationId) =>
              scheduleConversationSummary(currentRole, applicationId),
            memberReview: (applicationId) =>
              scheduleMemberReviewChanged(currentRole, applicationId),
            viewing: (applicationId, listingId) =>
              scheduleViewingChanged(currentRole, applicationId, listingId),
            lifecycle: (applicationId, listingId) =>
              scheduleLifecycleChanged(currentRole, applicationId, listingId),
            listing: (listingId) =>
              scheduleListingApplicationsChanged(currentRole, listingId),
            notifications: (eventUserId) => {
              const currentUserId = userIdRef.current;
              if (currentUserId && currentUserId !== eventUserId) return;
              scheduleNotificationsChanged(currentRole);
            },
          });
        },
        onConnected: () => {
          const currentRole = roleRef.current;
          if (currentRole) scheduleRealtimeResync(currentRole);
        },
        onConnectError: (connectError) => {
          if (isAuthRequiredError(connectError)) {
            pauseRealtimeReconnection();
            void recoverRealtimeSession(activeRole);
            return;
          }
          if (recordTransientHandshakeFailure()) return;
        },
        onServerDisconnect: () => {
          pauseRealtimeReconnection();
          void recoverRealtimeSession(activeRole);
        },
      },
      activeRole === "provider"
        ? { workspaceId: providerBinding?.workspaceId ?? null }
        : {},
    );

    return () => {
      resetRealtimeSchedules();
      disconnectRealtime();
    };
  }, [
    enabled,
    connectKey,
    providerBinding?.membershipId,
    providerBinding?.workspaceId,
    role,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const activeRole = role === "provider" ? "provider" : "applicant";

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (isRealtimeReconnectionPaused()) {
        void recoverRealtimeSession(activeRole);
        return;
      }
      const currentRole = roleRef.current;
      if (currentRole) scheduleRealtimeResync(currentRole);
    };

    const onOnline = () => {
      if (isRealtimeReconnectionPaused())
        void recoverRealtimeSession(activeRole);
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled, connectKey, role]);

  return children;
}
