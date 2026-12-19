import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function run(cmd, args, env = undefined) {
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    env: env ? { ...process.env, ...env } : process.env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function productionBuildEnv(overrides = {}) {
  return {
    NODE_ENV: "production",
    NEXT_PUBLIC_API_URL: "",
    NEXT_PUBLIC_SITE_URL: "",
    NEXT_PUBLIC_SYNTHETIC_E2E_BUILD: "",
    NEXT_PUBLIC_E2E_REALTIME_BRIDGE: "",
    ...overrides,
  };
}

function assertBuildRejects(env, pattern) {
  const result = spawnSync("npm", ["run", "build"], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status === 0) {
    console.error(`Expected build failure for env ${JSON.stringify(env)}`);
    process.exit(1);
  }
  if (!pattern.test(output)) {
    console.error(`Build failed but output did not match ${pattern}`);
    console.error(output.slice(-2000));
    process.exit(1);
  }
  console.log(`rejected as expected: ${pattern}`);
}

function chunksHaveBridge() {
  const dir = join(".next", "static", "chunks");
  if (!existsSync(dir)) return false;
  const visit = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) {
        if (visit(p)) return true;
      } else if (
        entry.name.endsWith(".js") &&
        readFileSync(p, "utf8").includes("renyqoRealtimeBrowserE2e")
      ) {
        return true;
      }
    }
    return false;
  };
  return visit(dir);
}

if (process.env.PHASE06A_SKIP_TOOLCHAIN !== "1") {
  run("npm", ["run", "format:check"]);
  run("npm", ["run", "lint"]);
  run("npm", ["run", "typecheck"]);
  run("npm", [
    "run",
    "test",
    "--",
    "src/lib/env/index.test.ts",
    "src/lib/realtime/browser-e2e-bridge.test.ts",
  ]);
}

assertBuildRejects(productionBuildEnv(), /NEXT_PUBLIC_API_URL is required/);
assertBuildRejects(
  productionBuildEnv({
    NEXT_PUBLIC_API_URL: "https://api.example.test",
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  }),
  /localhost origin/,
);

run(
  "npm",
  ["run", "build"],
  productionBuildEnv({
    NEXT_PUBLIC_API_URL: "https://api.example.test",
    NEXT_PUBLIC_SITE_URL: "https://app.example.test",
  }),
);
if (chunksHaveBridge()) {
  console.error("Deployable build must not embed browser E2E bridge");
  process.exit(1);
}
console.log("deployable production build: OK, no E2E bridge");

const { ensureE2eBuild, bundleHasE2eRealtimeBridge } =
  await import("../e2e/fixtures/ensure-e2e-build.mjs");
ensureE2eBuild({ realtime: true });
if (!bundleHasE2eRealtimeBridge()) {
  console.error("Synthetic E2E build should expose bridge when authorized");
  process.exit(1);
}
console.log("synthetic E2E production build: OK, bridge present when opted in");

ensureE2eBuild({ realtime: false });
if (bundleHasE2eRealtimeBridge()) {
  console.error("Synthetic E2E build without realtime must not expose bridge");
  process.exit(1);
}
console.log("synthetic E2E build without bridge flag: OK");
