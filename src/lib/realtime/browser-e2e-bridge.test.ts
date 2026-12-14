import { afterEach, describe, expect, it, vi } from "vitest";
import { installBrowserRealtimeE2eBridge } from "./browser-e2e-bridge";
import { disconnectRealtime, isRealtimeReconnectionPaused } from "./client";

afterEach(() => {
  delete window.renyqoRealtimeBrowserE2e;
  vi.unstubAllEnvs();
  disconnectRealtime();
});

describe("build-gated browser validation bridge", () => {
  it.each([undefined, "false", "1"])(
    "does not install with flag %s",
    (flag) => {
      vi.stubEnv("NEXT_PUBLIC_E2E_REALTIME_BRIDGE", flag);
      installBrowserRealtimeE2eBridge();
      expect(window.renyqoRealtimeBrowserE2e).toBeUndefined();
    },
  );

  it("keeps simulated recovery only in an explicitly opted-in validation build", () => {
    vi.stubEnv("NEXT_PUBLIC_E2E_REALTIME_BRIDGE", "true");
    installBrowserRealtimeE2eBridge();
    const bridge = window.renyqoRealtimeBrowserE2e;
    expect(bridge).toBeDefined();
    bridge?.simulateTransientHandshakeLimit();
    expect(bridge?.transientHandshakeFailures()).toBe(5);
    expect(isRealtimeReconnectionPaused()).toBe(true);
    bridge?.resumeConnection();
    expect(isRealtimeReconnectionPaused()).toBe(false);
  });
});
