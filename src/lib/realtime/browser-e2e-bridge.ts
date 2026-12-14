import {
  scheduleConversationMessage,
  scheduleMemberReviewChanged,
  scheduleNotificationsChanged,
  scheduleViewingChanged,
} from "./attention";
import {
  REALTIME_TRANSIENT_HANDSHAKE_LIMIT,
  getTransientHandshakeFailures,
  isRealtimeReconnectionPaused,
  recordTransientHandshakeFailure,
  resumeRealtimeConnection,
} from "./client";

export interface RenyqoRealtimeBrowserE2eBridge {
  scheduleConversationMessage: typeof scheduleConversationMessage;
  scheduleMemberReviewChanged: typeof scheduleMemberReviewChanged;
  scheduleNotificationsChanged: typeof scheduleNotificationsChanged;
  scheduleViewingChanged: typeof scheduleViewingChanged;
  isReconnectionPaused: typeof isRealtimeReconnectionPaused;
  transientHandshakeFailures: typeof getTransientHandshakeFailures;
  resumeConnection: typeof resumeRealtimeConnection;
  simulateTransientHandshakeLimit: () => void;
}

declare global {
  interface Window {
    renyqoRealtimeBrowserE2e?: RenyqoRealtimeBrowserE2eBridge;
  }
}

export function installBrowserRealtimeE2eBridge(): void {
  if (process.env.NEXT_PUBLIC_E2E_REALTIME_BRIDGE !== "true") return;
  if (typeof window === "undefined") return;
  window.renyqoRealtimeBrowserE2e = {
    scheduleConversationMessage,
    scheduleMemberReviewChanged,
    scheduleNotificationsChanged,
    scheduleViewingChanged,
    isReconnectionPaused: isRealtimeReconnectionPaused,
    transientHandshakeFailures: getTransientHandshakeFailures,
    resumeConnection: resumeRealtimeConnection,
    simulateTransientHandshakeLimit: () => {
      for (let index = 0; index < REALTIME_TRANSIENT_HANDSHAKE_LIMIT; index++) {
        recordTransientHandshakeFailure();
      }
    },
  };
}
