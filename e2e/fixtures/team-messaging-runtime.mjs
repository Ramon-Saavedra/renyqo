import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { chromium } from "playwright";
export const front = "http://127.0.0.1:43120",
  api = "http://127.0.0.1:43119";
// One isolated production server and the existing test factories, shared by checks.
export async function messagingRuntime(out, user) {
  await mkdir(out, { recursive: true });
  const loader = await createViteServer({
    configFile: false,
    resolve: { alias: { "@": path.resolve("src") } },
    server: { middlewareMode: true },
    appType: "custom",
  });
  let fixtures;
  try {
    const load = (file) => loader.ssrLoadModule("/src/" + file);
    fixtures = {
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
      ...(await load("features/provider/member-identity/colors.ts")),
      applicant: await load(
        "features/applicant/applications/testing/fixtures.ts",
      ),
    };
  } finally {
    await loader.close();
  }
  await cp(".next/static", ".next/standalone/.next/static", {
    recursive: true,
  });
  await cp("public", ".next/standalone/public", { recursive: true });
  const proxyApi = createServer((request, response) => {
    const applicant = request.headers.cookie?.includes(
      "fixture-role=applicant",
    );
    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify(
        request.url?.endsWith("auth/me")
          ? { ...user, role: applicant ? "applicant" : "provider" }
          : { nextStep: applicant ? "browse_listings" : "dashboard" },
      ),
    );
  });
  await new Promise((resolve, reject) => {
    proxyApi.once("error", reject);
    proxyApi.listen(43119, "127.0.0.1", resolve);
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
  let serverLog = "",
    browser;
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
    await new Promise((resolve) => proxyApi.close(resolve));
    await writeFile(path.join(out, "frontend.log"), serverLog);
  };
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        if (
          (await fetch(front + "/login", { signal: AbortSignal.timeout(2000) }))
            .status < 500
        )
          break;
      } catch {
        /* startup */
      }
      if (attempt === 80 || server.exitCode !== null)
        throw Error("Frontend startup failed: " + serverLog);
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
