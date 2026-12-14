"use client";
import { useEffect } from "react";
import { registerOpenConversation } from "@/lib/realtime/open-conversations";

export function useProviderConversationRealtime({
  applicationId,
  active,
  refresh,
}: {
  applicationId: string;
  active: boolean;
  refresh: () => Promise<void>;
}): void {
  useEffect(() => {
    if (!active) return;
    return registerOpenConversation(applicationId, () => {
      void refresh();
    });
  }, [active, applicationId, refresh]);
}
