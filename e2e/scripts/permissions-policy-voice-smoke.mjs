import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp } from "node:fs/promises";
import { chromium } from "playwright";
import { ensureE2eBuild } from "../fixtures/ensure-e2e-build.mjs";

const port = 34568;
const baseUrl = `http://127.0.0.1:${port}`;
const expectedPermissionsPolicy =
  "camera=(), microphone=(self), geolocation=(), payment=()";

ensureE2eBuild({ realtime: false });
await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
await cp("public", ".next/standalone/public", { recursive: true });
const server = spawn(process.execPath, [".next/standalone/server.js"], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (value) => {
  serverLog += value;
});
server.stderr.on("data", (value) => {
  serverLog += value;
});
let browser;
try {
  let response;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (server.exitCode !== null)
      throw new Error(`Next.js exited: ${serverLog}`);
    try {
      response = await fetch(`${baseUrl}/login`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) break;
    } catch {
      /* Retry only during server startup. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(response?.ok, `Next.js did not become ready: ${serverLog}`);
  assert.equal(
    response.headers.get("permissions-policy"),
    expectedPermissionsPolicy,
  );
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const csp = response.headers.get("content-security-policy");
  assert.ok(csp?.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("http://127.0.0.1:43119"));
  assert.ok(csp.includes("ws://127.0.0.1:43119"));

  browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  const context = await browser.newContext({ permissions: ["microphone"] });
  let sessionChecks = 0;
  // Match the existing unauthenticated auth/me contract; all UI/media code is real.
  await context.route(
    "http://127.0.0.1:43119/api/v1/auth/me",
    async (route) => {
      sessionChecks += 1;
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": baseUrl,
          "Access-Control-Allow-Credentials": "true",
        },
        body: JSON.stringify({ statusCode: 401, message: "Unauthorized" }),
      });
    },
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hydration|Content Security Policy|Refused to/i.test(message.text())
    )
      errors.push(message.text());
  });
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  assert.deepEqual(errors, []);
  await page
    .getByRole("button", { name: "Passwort anzeigen", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Passwort", { exact: true }).getAttribute("type"),
    "text",
  );
  assert.ok(sessionChecks > 0);
  const capture = await page.evaluate(async () => {
    let stream;
    let recorder;
    let timer;
    let bytes = 0;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stream.getAudioTracks().length === 0)
        throw new Error("Missing audio track");
      recorder = new MediaRecorder(stream);
      await new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Recording timed out")),
          10_000,
        );
        recorder.onerror = () => reject(new Error("MediaRecorder failed"));
        recorder.ondataavailable = ({ data }) => {
          bytes += data.size;
          if (bytes > 0 && recorder.state === "recording") recorder.stop();
        };
        recorder.onstop = resolve;
        recorder.start(100);
      });
    } finally {
      clearTimeout(timer);
      if (recorder?.state === "recording") recorder.stop();
      stream?.getTracks().forEach((track) => track.stop());
    }
    return {
      bytes,
      stopped: stream
        .getTracks()
        .every((track) => track.readyState === "ended"),
    };
  });
  assert.ok(capture.bytes > 0);
  assert.equal(capture.stopped, true);
  assert.deepEqual(errors, []);
  await context.close();

  // Prove the same browser rejects getUserMedia when the header denies it.
  const deniedContext = await browser.newContext({
    permissions: ["microphone"],
  });
  await deniedContext.route("**/login", async (route) => {
    const original = await route.fetch();
    await route.fulfill({
      response: original,
      headers: { ...original.headers(), "permissions-policy": "microphone=()" },
    });
  });
  const deniedPage = await deniedContext.newPage();
  await deniedPage.goto(`${baseUrl}/login`);
  const denied = await deniedPage.evaluate(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return "unexpected-success";
    } catch (error) {
      return error.name;
    }
  });
  assert.equal(denied, "NotAllowedError");
  await deniedContext.close();
  console.log(
    JSON.stringify({
      permissionsPolicy: expectedPermissionsPolicy,
      capture,
      denied,
      hydration: "passed",
      csp: "passed",
    }),
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
}
