import type * as environment from "@/lib/env";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { afterEach, describe, expect, it, vi } from "vitest";

const endpoint = vi.hoisted(() => ({ origin: "", defaultOrigin: "" }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof environment>();
  endpoint.defaultOrigin = actual.API_URL;
  return {
    ...actual,
    get API_URL() {
      return endpoint.origin || actual.API_URL;
    },
  };
});

import {
  REALTIME_SOCKET_OPTIONS,
  connectRealtime,
  disconnectRealtime,
  getTransientHandshakeFailures,
  isRealtimeReconnectionPaused,
  pauseRealtimeReconnection,
  recordTransientHandshakeFailure,
  resumeRealtimeConnection,
} from "./client";

let server: Server | null = null;
const defaults = { ...REALTIME_SOCKET_OPTIONS };
const workspaceId = "11111111-1111-4111-8111-111111111111";

async function transport(
  reject: () => boolean,
  authRequired = false,
  layer: "namespace" | "transport" = "namespace",
) {
  const http = createServer();
  let attempts = 0;
  server = new Server(http, {
    transports: ["websocket"],
    allowRequest: (_request, done) => {
      if (layer === "transport") attempts += 1;
      done(null, layer !== "transport" || !reject());
    },
  });
  const namespace = server.of("/realtime");
  namespace.use((socket, next) => {
    if (layer === "namespace") attempts += 1;
    expect(socket.handshake.auth.workspaceId).toBe(workspaceId);
    if (layer === "transport" || !reject()) return next();
    const error = Object.assign(new Error("middleware rejection"), {
      data: {
        code: authRequired ? "AUTH_REQUIRED" : "TEMPORARILY_UNAVAILABLE",
      },
    });
    next(error);
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const address = http.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  endpoint.origin = `http://127.0.0.1:${address.port}`;
  // Keep the production policy and real transport; only shorten test backoff.
  Object.assign(REALTIME_SOCKET_OPTIONS, {
    reconnectionDelay: 10,
    reconnectionDelayMax: 20,
    randomizationFactor: 0,
  });
  const connected = vi.fn();
  connectRealtime(
    {
      onConnected: connected,
      onConnectError: () => {
        if (authRequired) pauseRealtimeReconnection();
        else recordTransientHandshakeFailure();
      },
      onDomainEvent: vi.fn(),
      onServerDisconnect: vi.fn(),
    },
    { workspaceId },
  );
  return { attempts: () => attempts, connected, namespace };
}

afterEach(async () => {
  disconnectRealtime();
  Object.assign(REALTIME_SOCKET_OPTIONS, defaults);
  if (server)
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
  endpoint.origin = endpoint.defaultOrigin;
});

describe("production realtime client against Socket.IO middleware", () => {
  it("pauses after five actual namespace rejections, then reconnects after explicit recovery", async () => {
    let rejecting = true;
    const t = await transport(() => rejecting);
    await vi.waitFor(() => expect(isRealtimeReconnectionPaused()).toBe(true), {
      timeout: 1500,
    });
    expect(t.attempts()).toBe(5);
    expect(getTransientHandshakeFailures()).toBe(5);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(t.attempts()).toBe(5);
    rejecting = false;
    resumeRealtimeConnection();
    await vi.waitFor(() => expect(t.connected).toHaveBeenCalledOnce());
    expect(t.attempts()).toBe(6);
    expect(getTransientHandshakeFailures()).toBe(0);
    expect(isRealtimeReconnectionPaused()).toBe(false);
    disconnectRealtime();
    await vi.waitFor(() => expect(t.namespace.sockets.size).toBe(0));
  });

  it("cancels a pending rejected-namespace retry when the binding is disconnected", async () => {
    const t = await transport(() => true);
    await vi.waitFor(() => expect(t.attempts()).toBeGreaterThan(0));
    disconnectRealtime();
    const attempts = t.attempts();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(t.attempts()).toBe(attempts);
    expect(getTransientHandshakeFailures()).toBe(0);
  });

  it("does not retry or count an AUTH_REQUIRED middleware rejection", async () => {
    const t = await transport(() => true, true);
    await vi.waitFor(() => expect(isRealtimeReconnectionPaused()).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(t.attempts()).toBe(1);
    expect(getTransientHandshakeFailures()).toBe(0);
  });
  it("bounds automatic transport failures without adding a parallel namespace retry loop", async () => {
    let rejecting = true;
    const t = await transport(() => rejecting, false, "transport");
    await vi.waitFor(() => expect(isRealtimeReconnectionPaused()).toBe(true), {
      timeout: 1500,
    });
    expect(t.attempts()).toBe(5);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(t.attempts()).toBe(5);
    rejecting = false;
    resumeRealtimeConnection();
    await vi.waitFor(() => expect(t.connected).toHaveBeenCalledOnce());
    expect(t.attempts()).toBe(6);
    expect(getTransientHandshakeFailures()).toBe(0);
  });
});
