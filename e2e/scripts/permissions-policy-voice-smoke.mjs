import { spawn } from "node:child_process";
import { cp } from "node:fs/promises";
import { chromium } from "playwright";
import { ensureE2eBuild } from "../fixtures/ensure-e2e-build.mjs";

const port = 34568;
const baseUrl = `http://127.0.0.1:${port}`;
const expectedPermissionsPolicy =
  "camera=(), microphone=(self), geolocation=(), payment=()";

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/login`);
      if (response.ok) return response;
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Next.js server did not become ready");
}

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

try {
  const response = await waitForServer();
  const permissionsPolicy = response.headers.get("permissions-policy");
  if (permissionsPolicy !== expectedPermissionsPolicy) {
    throw new Error(
      `Unexpected Permissions-Policy: ${permissionsPolicy ?? "(missing)"}`,
    );
  }

  const browser = await chromium.launch();
  const context = await browser.newContext();
  await context.grantPermissions(["microphone"], { origin: baseUrl });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login`, { waitUntil: "load" });

  const captureResult = await page.evaluate(async () => {
    const audioContext =
      globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!audioContext || typeof MediaRecorder === "undefined") {
      return { ok: false, reason: "unsupported-apis" };
    }

    const ctx = new audioContext();
    const oscillator = ctx.createOscillator();
    const destination = ctx.createMediaStreamDestination();
    oscillator.connect(destination);
    oscillator.start();

    const stream = destination.stream;
    const recorder = new MediaRecorder(stream);
    const started = await new Promise((resolve, reject) => {
      recorder.onstart = () => resolve(true);
      recorder.onerror = () => reject(new Error("recorder-error"));
      recorder.start(50);
    });
    recorder.stop();
    oscillator.stop();
    await ctx.close();

    const tracks = stream.getAudioTracks();
    for (const track of tracks) track.stop();
    return { ok: started === true, reason: "voice-capture" };
  });

  if (!captureResult.ok) {
    throw new Error(`Voice capture smoke failed: ${captureResult.reason}`);
  }

  await browser.close();
  console.log("Permissions-Policy voice smoke OK");
} finally {
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
}