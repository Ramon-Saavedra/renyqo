import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { chromium } from "playwright";
import { Server } from "socket.io";

export const front = "http://127.0.0.1:43120";
export const api = "http://127.0.0.1:43119";

export async function loadProviderE2eFixtures() {
  const loader = await createViteServer({
    configFile: false,
    resolve: { alias: { "@": path.resolve("src") } },
    server: { middlewareMode: true },
    appType: "custom",
  });
  try {
    const load = (file) => loader.ssrLoadModule("/src/" + file);
    return {
      ...(await load(
        "features/provider/dashboard/applicant-workflow/testing/workspace-fixture.ts",
      )),
      ...(await load(
        "features/provider/dashboard/applicant-workflow/testing/conversation-fixture.ts",
      )),
      ...(await load(
        "features/provider/workspaces/testing/workspace-fixture.tsx",
      )),
      ...(await load("lib/attention/fixtures.ts")),
      ...(await load("features/viewing-workflow/snapshot/test-projection.ts")),
      ...(await load("features/provider/member-identity/colors.ts")),
      applicant: await load(
        "features/applicant/applications/testing/fixtures.ts",
      ),
    };
  } finally {
    await loader.close();
  }
}

export async function providerRealtimeRuntime(out, user, fixture) {
  await mkdir(out, { recursive: true });

  await cp(".next/static", ".next/standalone/.next/static", {
    recursive: true,
  });
  await cp("public", ".next/standalone/public", { recursive: true });

  let activeFixture = fixture;
  let handshakeAttempts = 0;
  let handshakeFailuresRemaining = 0;
  let activeSocket = null;

  const httpServer = createServer();
  httpServer.on("request", (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname.startsWith("/socket.io")) {
      return;
    }
    response.setHeader("Access-Control-Allow-Origin", front);
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader(
      "Access-Control-Allow-Headers",
      "content-type,x-csrf-token,x-workspace-id",
    );
    response.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (!url.pathname.startsWith("/api/v1/")) {
      response.writeHead(404);
      response.end();
      return;
    }
    void activeFixture.handleHttpRequest(request, response);
  });

  const io = new Server(httpServer, {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    cors: { origin: front, credentials: true },
  });
  const realtimeNamespace = io.of("/realtime");

  realtimeNamespace.use((_socket, next) => {
    handshakeAttempts += 1;
    if (handshakeFailuresRemaining > 0) {
      handshakeFailuresRemaining -= 1;
      const error = new Error("synthetic handshake rejection");
      error.data = { code: "TRANSPORT_CLOSED" };
      next(error);
      return;
    }
    next();
  });

  realtimeNamespace.on("connection", (socket) => {
    activeSocket = socket;
    socket.on("disconnect", () => {
      if (activeSocket === socket) activeSocket = null;
    });
  });

  await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(43119, "127.0.0.1", resolve);
  });

  const server = spawn(process.execPath, [".next/standalone/server.js"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXT_PUBLIC_API_URL: api,
      NEXT_PUBLIC_SITE_URL: front,
      NEXT_PUBLIC_REALTIME_ENABLED: "true",
      HOSTNAME: "127.0.0.1",
      PORT: "43120",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverLog = "";
  let browser;
  server.stdout.on("data", (value) => {
    serverLog += value;
  });
  server.stderr.on("data", (value) => {
    serverLog += value;
  });

  const close = async () => {
    await browser?.close();
    await new Promise((resolve) => io.close(resolve));
    if (server.exitCode === null) {
      server.kill("SIGTERM");
      await new Promise((resolve) => server.once("exit", resolve));
    }
    await new Promise((resolve) => httpServer.close(resolve));
    await writeFile(path.join(out, "frontend.log"), serverLog);
  };

  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        if (
          (await fetch(`${front}/login`, { signal: AbortSignal.timeout(2000) }))
            .status < 500
        ) {
          break;
        }
      } catch {
        /* startup */
      }
      if (attempt === 80 || server.exitCode !== null) {
        throw new Error(`Frontend startup failed: ${serverLog}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    browser = await chromium.launch({
      headless: true,
      channel: process.env.E2E_BROWSER_CHANNEL ?? "msedge",
    });
    return {
      browser,
      close,
      setFixture(next) {
        activeFixture = next;
      },
      handshakeAttempts() {
        return handshakeAttempts;
      },
      setHandshakeFailures(count) {
        handshakeFailuresRemaining = count;
      },
      emitDomainEvent(payload) {
        if (!activeSocket) throw new Error("No active realtime socket");
        activeSocket.emit("domain-event", payload);
      },
      waitForSocket(timeoutMs = 15_000) {
        const existing =
          activeSocket ?? realtimeNamespace.sockets.values().next().value;
        if (existing) {
          activeSocket = existing;
          return Promise.resolve(existing);
        }
        return new Promise((resolve, reject) => {
          const onConnection = (socket) => {
            activeSocket = socket;
            cleanup();
            resolve(socket);
          };
          const timer = setTimeout(() => {
            cleanup();
            reject(
              new Error(
                `Timed out waiting for realtime socket (sockets=${realtimeNamespace.sockets.size})`,
              ),
            );
          }, timeoutMs);
          const cleanup = () => {
            clearTimeout(timer);
            realtimeNamespace.off("connection", onConnection);
          };
          realtimeNamespace.on("connection", onConnection);
        });
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
