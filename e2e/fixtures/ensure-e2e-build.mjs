import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const markerPath = path.resolve(".next/e2e-build-marker.json");
const chunkDir = path.resolve(".next/static/chunks");

function inputDigest() {
  const files = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { encoding: "utf8" },
  )
    .split("\0")
    .filter(
      (file) =>
        file &&
        /^(src\/|public\/|package(-lock)?\.json$|[^/]*config\.[^/]+$)/.test(
          file,
        ),
    );
  for (const file of [
    ".env",
    ".env.local",
    ".env.production",
    ".env.production.local",
  ])
    if (existsSync(file)) files.push(file);
  const hash = createHash("sha256");
  for (const file of [...new Set(files)].sort())
    hash.update(file).update("\0").update(readFileSync(file));
  return hash.digest("hex");
}

export function bundleHasE2eRealtimeBridge() {
  if (!existsSync(chunkDir)) return false;
  return readdirSync(chunkDir, { recursive: true }).some(
    (file) =>
      file.endsWith(".js") &&
      readFileSync(path.join(chunkDir, file), "utf8").includes(
        "renyqoRealtimeBrowserE2e",
      ),
  );
}

export function ensureE2eBuild({ realtime = false } = {}) {
  const desired = {
    apiUrl: "http://127.0.0.1:43119",
    siteUrl: "http://127.0.0.1:43120",
    realtime,
    realtimeFlag: realtime ? "true" : "false",
    bridgeFlag: realtime ? "true" : "false",
    syntheticE2eBuild: "true",
    inputDigest: inputDigest(),
    publicEnvironment: Object.fromEntries(
      Object.entries(process.env)
        .filter(([key]) => key.startsWith("NEXT_PUBLIC_"))
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  if (existsSync(markerPath)) {
    try {
      const current = JSON.parse(readFileSync(markerPath, "utf8"));
      if (
        JSON.stringify(current) === JSON.stringify(desired) &&
        existsSync(".next/standalone/server.js") &&
        bundleHasE2eRealtimeBridge() === realtime
      )
        return;
    } catch {
      /* Missing or outdated artifact: rebuild from current inputs. */
    }
  }
  const result = spawnSync(
    process.execPath,
    ["node_modules/next/dist/bin/next", "build"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_PUBLIC_API_URL: desired.apiUrl,
        NEXT_PUBLIC_SITE_URL: desired.siteUrl,
        NEXT_PUBLIC_REALTIME_ENABLED: desired.realtimeFlag,
        NEXT_PUBLIC_E2E_REALTIME_BRIDGE: desired.bridgeFlag,
        NEXT_PUBLIC_SYNTHETIC_E2E_BUILD: desired.syntheticE2eBuild,
      },
    },
  );
  if (result.status !== 0) throw new Error("E2E production build failed");
  if (bundleHasE2eRealtimeBridge() !== realtime)
    throw new Error("Unexpected E2E bridge exposure in browser bundle");
  writeFileSync(markerPath, JSON.stringify(desired, null, 2));
}
