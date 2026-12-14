import { io, type Socket } from "socket.io-client";
import { API_URL } from "@/lib/env";
import { clearRecentEvents } from "./recent-events";

const websocketTransports: string[] = ["websocket"];

export const REALTIME_SOCKET_OPTIONS = {
  path: "/socket.io",
  transports: websocketTransports,
  withCredentials: true,
  reconnection: true,
  reconnectionDelay: 1_000,
  reconnectionDelayMax: 30_000,
  randomizationFactor: 0.5,
  timeout: 20_000,
  multiplex: false,
};

export const REALTIME_TRANSIENT_HANDSHAKE_LIMIT = 5;

export function realtimeEndpoint(apiOrigin: string = API_URL): string {
  return `${apiOrigin}/realtime`;
}

export interface RealtimeHandlers {
  readonly onDomainEvent: (payload: unknown) => void;
  readonly onConnected: () => void;
  readonly onConnectError: (error: unknown) => void;
  readonly onServerDisconnect: () => void;
}

export interface RealtimeConnectOptions {
  readonly workspaceId?: string | null;
}

let epoch = 0;
let socket: Socket | null = null;
let reconnectionPaused = false;
let boundWorkspaceId: string | null = null;
let transientHandshakeFailures = 0;
let namespaceRetryTimer: ReturnType<typeof setTimeout> | null = null;

function clearNamespaceRetry(): void {
  if (namespaceRetryTimer !== null) clearTimeout(namespaceRetryTimer);
  namespaceRetryTimer = null;
}

export function getRealtimeEpoch(): number {
  return epoch;
}

export function isRealtimeReconnectionPaused(): boolean {
  return reconnectionPaused;
}

export function getTransientHandshakeFailures(): number {
  return transientHandshakeFailures;
}

export function connectRealtime(
  handlers: RealtimeHandlers,
  options: RealtimeConnectOptions = {},
): void {
  const workspaceId = options.workspaceId ?? null;
  if (socket && boundWorkspaceId === workspaceId) return;
  if (socket) disconnectRealtime();
  epoch += 1;
  const current = epoch;
  reconnectionPaused = false;
  transientHandshakeFailures = 0;
  boundWorkspaceId = workspaceId;
  const next = io(realtimeEndpoint(), {
    ...REALTIME_SOCKET_OPTIONS,
    ...(workspaceId ? { auth: { workspaceId } } : {}),
  });
  socket = next;

  next.on("domain-event", (payload: unknown) => {
    if (current !== epoch) return;
    handlers.onDomainEvent(payload);
  });
  next.on("connect", () => {
    if (current !== epoch) return;
    clearNamespaceRetry();
    transientHandshakeFailures = 0;
    handlers.onConnected();
  });
  next.on("connect_error", (error: unknown) => {
    if (current !== epoch) return;
    handlers.onConnectError(error);
    // Namespace middleware rejection destroys the socket subscription. Unlike a
    // transport failure, Socket.IO will not reconnect it automatically.
    if (current !== epoch || reconnectionPaused || next.active) return;
    clearNamespaceRetry();
    const delay = Math.min(
      REALTIME_SOCKET_OPTIONS.reconnectionDelay *
        2 ** Math.max(0, transientHandshakeFailures - 1),
      REALTIME_SOCKET_OPTIONS.reconnectionDelayMax,
    );
    const jitter = REALTIME_SOCKET_OPTIONS.randomizationFactor;
    namespaceRetryTimer = setTimeout(
      () => {
        namespaceRetryTimer = null;
        if (current === epoch && !reconnectionPaused && !next.connected)
          next.connect();
      },
      delay * (1 - jitter + 2 * jitter * Math.random()),
    );
  });
  next.on("disconnect", (reason: string) => {
    if (current !== epoch) return;
    if (reason === "io server disconnect") handlers.onServerDisconnect();
  });
}

export function recordTransientHandshakeFailure(): boolean {
  transientHandshakeFailures += 1;
  if (transientHandshakeFailures < REALTIME_TRANSIENT_HANDSHAKE_LIMIT) {
    return false;
  }
  pauseRealtimeReconnection();
  return true;
}

export function pauseRealtimeReconnection(): void {
  clearNamespaceRetry();
  reconnectionPaused = true;
  socket?.io.reconnection(false);
}

export function resumeRealtimeConnection(): void {
  clearNamespaceRetry();
  reconnectionPaused = false;
  transientHandshakeFailures = 0;
  if (!socket) return;
  socket.io.reconnection(true);
  if (!socket.connected) socket.connect();
}

export function disconnectRealtime(): void {
  clearNamespaceRetry();
  epoch += 1;
  reconnectionPaused = false;
  transientHandshakeFailures = 0;
  boundWorkspaceId = null;
  clearRecentEvents();
  const current = socket;
  socket = null;
  if (!current) return;
  current.removeAllListeners();
  current.disconnect();
}
