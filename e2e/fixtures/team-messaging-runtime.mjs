import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { loadProviderE2eFixtures } from "./provider-realtime-runtime.mjs";

export const front = "http://127.0.0.1:43120";
export const api = "http://127.0.0.1:43119";

export { loadProviderE2eFixtures };

export async function messagingRuntime(out, fixtures, fixtureRegistry) {
  await mkdir(out, { recursive: true });

  await cp(".next/static", ".next/standalone/.next/static", {
    recursive: true,
  });
  await cp("public", ".next/standalone/public", { recursive: true });

  const httpServer = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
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
      return;
    }
    const active = fixtureRegistry.current;
    if (!active) {
      response.writeHead(503, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: "fixture not ready" }));
      return;
    }
    void active.handleHttpRequest(request, response);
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
    return { ...fixtures, browser, close };
  } catch (error) {
    await close();
    throw error;
  }
}
