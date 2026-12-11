"use client";
import { useEffect } from "react";
import { registerOpenConversation } from "@/lib/realtime/open-conversations";

// Reuse existing invalidations, with one HTTP/acknowledgement owner. This does
// not activate Provider sockets or add polling; fan-out remains Phase 4.5.12.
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
