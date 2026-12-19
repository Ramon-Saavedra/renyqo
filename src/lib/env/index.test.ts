import { afterEach, describe, expect, it, vi } from "vitest";

describe("public environment contracts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults off unless the public realtime flag is exactly true", async () => {
    const { isRealtimeEnabled } = await import("./index");
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", undefined);
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "false");
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "1");
    expect(isRealtimeEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_REALTIME_ENABLED", "true");
    expect(isRealtimeEnabled()).toBe(true);
  });

  it("rejects deployable production artifacts without explicit public URLs", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(import("./index")).rejects.toThrow(
      /NEXT_PUBLIC_API_URL is required/,
    );
  });

  it("allows synthetic E2E production builds to use loopback origins", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SYNTHETIC_E2E_BUILD", "true");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://127.0.0.1:43119");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://127.0.0.1:43120");
    const env = await import("./index");
    expect(env.API_URL).toBe("http://127.0.0.1:43119");
    expect(env.SITE_URL).toBe("http://127.0.0.1:43120");
  });

  it("rejects localhost origins in deployable production artifacts", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    await expect(import("./index")).rejects.toThrow(/localhost origin/);
  });
});
