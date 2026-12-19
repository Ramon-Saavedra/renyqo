import { afterEach, describe, expect, it, vi } from "vitest";

describe("response security headers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  function stubProductionDeployable() {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SYNTHETIC_E2E_BUILD", "");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example.test");
  }

  it("includes CSP with API and websocket origins", async () => {
    stubProductionDeployable();
    const { buildContentSecurityPolicy, buildAppSecurityHeaders } =
      await import("./response-security-headers");
    const csp = buildContentSecurityPolicy("https://api.example.test");
    expect(csp).toContain(
      "connect-src 'self' https://api.example.test wss://api.example.test",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    const headers = buildAppSecurityHeaders();
    expect(
      headers.find((h) => h.key === "Content-Security-Policy")?.value,
    ).toBe(csp);
  });

  it("omits HSTS outside deployable HTTPS production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    const { buildAppSecurityHeaders } =
      await import("./response-security-headers");
    expect(
      buildAppSecurityHeaders().some(
        (h) => h.key === "Strict-Transport-Security",
      ),
    ).toBe(false);
  });

  it("allows microphone only for same-origin voice capture", async () => {
    stubProductionDeployable();
    const { PERMISSIONS_POLICY, buildAppSecurityHeaders } =
      await import("./response-security-headers");
    expect(PERMISSIONS_POLICY).toBe(
      "camera=(), microphone=(self), geolocation=(), payment=()",
    );
    expect(
      buildAppSecurityHeaders().find((h) => h.key === "Permissions-Policy")
        ?.value,
    ).toBe(PERMISSIONS_POLICY);
  });

  it("enables HSTS for deployable HTTPS production", async () => {
    stubProductionDeployable();
    const { buildAppSecurityHeaders } =
      await import("./response-security-headers");
    expect(
      buildAppSecurityHeaders().find(
        (h) => h.key === "Strict-Transport-Security",
      )?.value,
    ).toContain("max-age=31536000");
  });
});
