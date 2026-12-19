import { afterEach, describe, expect, it, vi } from "vitest";

function stubPublicEnv(
  values: Partial<
    Record<
      | "NODE_ENV"
      | "NEXT_PUBLIC_API_URL"
      | "NEXT_PUBLIC_SITE_URL"
      | "NEXT_PUBLIC_SYNTHETIC_E2E_BUILD"
      | "NEXT_PUBLIC_E2E_REALTIME_BRIDGE"
      | "NEXT_PUBLIC_REALTIME_ENABLED",
      string | undefined
    >
  >,
) {
  const defaults = {
    NODE_ENV: "test",
    NEXT_PUBLIC_API_URL: "",
    NEXT_PUBLIC_SITE_URL: "",
    NEXT_PUBLIC_SYNTHETIC_E2E_BUILD: "",
    NEXT_PUBLIC_E2E_REALTIME_BRIDGE: "",
    NEXT_PUBLIC_REALTIME_ENABLED: "",
  };
  for (const [key, value] of Object.entries({ ...defaults, ...values })) {
    vi.stubEnv(key, value);
  }
}

function stubDeployableProduction(
  overrides: Partial<
    Record<"NEXT_PUBLIC_API_URL" | "NEXT_PUBLIC_SITE_URL", string | undefined>
  > = {},
) {
  stubPublicEnv({
    NODE_ENV: "production",
    NEXT_PUBLIC_SYNTHETIC_E2E_BUILD: "",
    NEXT_PUBLIC_E2E_REALTIME_BRIDGE: "",
    NEXT_PUBLIC_API_URL: overrides.NEXT_PUBLIC_API_URL ?? "",
    NEXT_PUBLIC_SITE_URL: overrides.NEXT_PUBLIC_SITE_URL ?? "",
  });
}

describe("public environment contracts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults off unless the public realtime flag is exactly true", async () => {
    stubPublicEnv({});
    const { isRealtimeEnabled } = await import("./index");
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "false");
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "1");
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "true");
    expect(isRealtimeEnabled()).toBe(true);
  });

  it("requires NEXT_PUBLIC_API_URL when missing in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_SITE_URL: "https://app.example.test",
    });
    await expect(import("./index")).rejects.toThrow(
      /NEXT_PUBLIC_API_URL is required/,
    );
  });

  it("requires NEXT_PUBLIC_SITE_URL when missing in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "https://api.example.test",
    });
    await expect(import("./index")).rejects.toThrow(
      /NEXT_PUBLIC_SITE_URL is required/,
    );
  });

  it("accepts valid public HTTPS origins in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "https://api.example.test",
      NEXT_PUBLIC_SITE_URL: "https://app.example.test",
    });
    const env = await import("./index");
    expect(env.API_URL).toBe("https://api.example.test");
    expect(env.SITE_URL).toBe("https://app.example.test");
  });

  it("rejects scheme-less URLs in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "api.example.test",
      NEXT_PUBLIC_SITE_URL: "https://app.example.test",
    });
    await expect(import("./index")).rejects.toThrow(/valid HTTP or HTTPS URL/);
  });

  it("rejects unsupported schemes in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "javascript:alert(1)",
      NEXT_PUBLIC_SITE_URL: "https://app.example.test",
    });
    await expect(import("./index")).rejects.toThrow(/http or https scheme/);
  });

  it("rejects malformed URLs in deployable production", async () => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "https://",
      NEXT_PUBLIC_SITE_URL: "https://app.example.test",
    });
    await expect(import("./index")).rejects.toThrow(/valid HTTP or HTTPS URL/);
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://127.12.0.1:3000",
    "http://[::1]:3000",
    "http://[0:0:0:0:0:0:0:1]:3000",
    "https://LOCALHOST",
  ])("rejects loopback host %s in deployable production", async (siteUrl) => {
    stubDeployableProduction({
      NEXT_PUBLIC_API_URL: "https://api.example.test",
      NEXT_PUBLIC_SITE_URL: siteUrl,
    });
    await expect(import("./index")).rejects.toThrow(/loopback hostname/);
  });

  it("allows synthetic E2E production builds to use loopback origins", async () => {
    stubPublicEnv({
      NODE_ENV: "production",
      NEXT_PUBLIC_SYNTHETIC_E2E_BUILD: "true",
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:43119",
      NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:43120",
    });
    const env = await import("./index");
    expect(env.API_URL).toBe("http://127.0.0.1:43119");
    expect(env.SITE_URL).toBe("http://127.0.0.1:43120");
  });

  it("uses development fallbacks when URLs are absent outside deployable production", async () => {
    stubPublicEnv({ NODE_ENV: "development" });
    const env = await import("./index");
    expect(env.API_URL).toBe("http://localhost:3000");
    expect(env.SITE_URL).toBe("http://localhost:3000");
  });
});
