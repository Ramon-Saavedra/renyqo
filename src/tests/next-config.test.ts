import { afterEach, describe, expect, it, vi } from "vitest";

describe("next.config security headers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("sets deployable security headers on all paths", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SYNTHETIC_E2E_BUILD", "");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example.test");

    const nextConfig = (await import("../../next.config")).default;
    const { REFERRER_POLICY } = await import("../../next.config");
    expect(REFERRER_POLICY).toBe("strict-origin-when-cross-origin");
    expect(nextConfig.headers).toEqual(expect.any(Function));

    const headers = await nextConfig.headers?.();
    const route = headers?.[0];
    expect(route?.source).toBe("/:path*");
    const keys = new Set(route?.headers.map((header) => header.key));
    expect(keys).toEqual(
      new Set([
        "Referrer-Policy",
        "X-Content-Type-Options",
        "X-Frame-Options",
        "Permissions-Policy",
        "Content-Security-Policy",
        "Strict-Transport-Security",
      ]),
    );
    expect(route?.headers.find((h) => h.key === "Referrer-Policy")?.value).toBe(
      REFERRER_POLICY,
    );
  });
});
