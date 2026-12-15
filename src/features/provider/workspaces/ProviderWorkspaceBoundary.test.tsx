import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderWorkspaceBoundary } from "./ProviderWorkspaceBoundary";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";
import { useProviderWorkspace } from "./scope-context";
import { discoverWorkspaces, readCurrentWorkspace } from "./api";
import {
  current,
  discovery,
  deferred,
  workspaceA,
  workspaceB,
} from "./testing/workspace-fixture";
import type * as workspaceApi from "./api";
import { recoverRealtimeSession } from "@/lib/realtime/session-guard";
import {
  disconnectRealtime,
  isRealtimeReconnectionPaused,
} from "@/lib/realtime/client";
import {
  getProviderRealtimeBinding,
  providerEnvelopeMatches,
  requestProviderWorkspaceRebootstrap,
} from "./realtime-scope";

vi.mock("./api", () => ({
  discoverWorkspaces: vi.fn(),
  readCurrentWorkspace: vi.fn(),
}));
const { router } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
}));
function navigate(href: string) {
  window.history.pushState(null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
function OperationalView() {
  const { current, key } = useProviderWorkspace();
  return (
    <>
      <WorkspaceSwitcher />
      <p>{current.workspace.displayName}</p>
      <output data-testid="scope">{key}</output>
    </>
  );
}
beforeEach(() => {
  vi.mocked(discoverWorkspaces)
    .mockReset()
    .mockResolvedValue([discovery(), discovery(workspaceB)]);
  vi.mocked(readCurrentWorkspace)
    .mockReset()
    .mockImplementation((options) =>
      Promise.resolve(
        current(new Headers(options.headers).get("x-workspace-id")!),
      ),
    );
  router.push.mockReset().mockImplementation(navigate);
  router.replace.mockReset().mockImplementation(navigate);
  window.history.replaceState(null, "", "/provider/dashboard");
});
afterEach(() => {
  cleanup();
  disconnectRealtime();
  vi.unstubAllGlobals();
});

describe("provider workspace boundary", () => {
  it("keeps operational content unmounted until explicit multi-workspace selection", async () => {
    render(
      <ProviderWorkspaceBoundary>
        <OperationalView />
      </ProviderWorkspaceBoundary>,
    );
    expect(screen.queryByTestId("scope")).toBeNull();
    const select = await screen.findByRole("combobox", {
      name: "Arbeitsbereich",
    });
    fireEvent.change(select, { target: { value: workspaceA } });
    await waitFor(() => expect(screen.getByTestId("scope")).toBeTruthy());
    expect(window.location.search).toBe("?workspaceId=" + workspaceA);
  });
  it("writes automatic single-workspace selection to URL without showing a selector", async () => {
    vi.mocked(discoverWorkspaces).mockResolvedValue([discovery()]);
    render(
      <ProviderWorkspaceBoundary>
        <OperationalView />
      </ProviderWorkspaceBoundary>,
    );
    await waitFor(() =>
      expect(window.location.search).toBe("?workspaceId=" + workspaceA),
    );
    await waitFor(() => expect(screen.getByTestId("scope")).toBeTruthy());
    expect(screen.queryByRole("combobox")).toBeNull();
  });
  it("clears resource URL state and hides old operations during a switch and browser navigation", async () => {
    window.history.replaceState(
      null,
      "",
      "/provider/dashboard?workspaceId=" +
        workspaceA +
        "&listingId=old&applicationId=old",
    );
    render(
      <ProviderWorkspaceBoundary>
        <OperationalView />
      </ProviderWorkspaceBoundary>,
    );
    await screen.findByTestId("scope");
    const old = screen.getByTestId("scope").textContent;
    const pending = deferred<ReturnType<typeof current>>();
    vi.mocked(readCurrentWorkspace).mockReturnValueOnce(pending.promise);
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: workspaceB },
    });
    expect(screen.queryByTestId("scope")).toBeNull();
    expect(window.location.search).toBe("?workspaceId=" + workspaceB);
    await waitFor(() => expect(readCurrentWorkspace).toHaveBeenCalledTimes(2));
    await act(async () => pending.resolve(current(workspaceB)));
    await waitFor(() =>
      expect(screen.getByTestId("scope").textContent).not.toBe(old),
    );
    act(() => window.history.back());
    await waitFor(() => expect(window.location.search).toContain(workspaceA));
    await waitFor(() =>
      expect(screen.getByTestId("scope").textContent).toContain(workspaceA),
    );
  });
  it("leaves applicant/public children outside the provider boundary", () => {
    window.history.replaceState(null, "", "/applicant/applications");
    render(
      <ProviderWorkspaceBoundary>
        <p>Applicant content</p>
      </ProviderWorkspaceBoundary>,
    );
    expect(screen.getByText("Applicant content")).toBeTruthy();
    expect(discoverWorkspaces).not.toHaveBeenCalled();
  });

  it.each([403, 404])(
    "rebootstraps through the real registration and removes revoked scope on HTTP %s",
    async (status) => {
      // Keep recovery, registry, bootstrap, client state and API parsing real.
      // Only the HTTP transport and Next navigation are replaced.
      const api = await vi.importActual<typeof workspaceApi>("./api");
      vi.mocked(discoverWorkspaces).mockImplementation(api.discoverWorkspaces);
      vi.mocked(readCurrentWorkspace).mockImplementation(
        api.readCurrentWorkspace,
      );
      const discoveryResponse = deferred<Response>();
      let revoked = false;
      let discoveryRequests = 0;
      const fetch = vi.fn<typeof globalThis.fetch>(async (input, options) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/me"))
          return Response.json({
            id: "provider-1",
            name: "Provider",
            email: "provider@example.invalid",
            role: "provider",
            providerType: "company",
            companyName: "Example",
          });
        if (url.endsWith("/api/v1/provider/workspaces")) {
          discoveryRequests += 1;
          return discoveryRequests === 1
            ? Response.json([discovery()])
            : discoveryResponse.promise;
        }
        if (url.endsWith("/api/v1/provider/workspaces/current")) {
          expect(new Headers(options?.headers).get("x-workspace-id")).toBe(
            workspaceA,
          );
          return revoked
            ? Response.json({ message: "Workspace unavailable" }, { status })
            : Response.json(current());
        }
        throw new Error("Unexpected request: " + url);
      });
      vi.stubGlobal("fetch", fetch);
      window.history.replaceState(
        null,
        "",
        "/provider/dashboard?workspaceId=" + workspaceA,
      );
      const { unmount } = render(
        <ProviderWorkspaceBoundary>
          <OperationalView />
        </ProviderWorkspaceBoundary>,
      );
      await screen.findByTestId("scope");
      const staleBinding = {
        workspaceId: workspaceA,
        membershipId: workspaceA,
      };
      await waitFor(() =>
        expect(getProviderRealtimeBinding()).toEqual(staleBinding),
      );
      expect(providerEnvelopeMatches(staleBinding)).toBe(true);
      const oldSignal =
        vi.mocked(readCurrentWorkspace).mock.calls[0]?.[0].signal;

      revoked = true;
      await act(async () => {
        await recoverRealtimeSession("provider");
      });
      expect(discoveryRequests).toBe(2);
      expect(screen.queryByTestId("scope")).toBeNull();
      expect(screen.getByRole("status").textContent).toContain("wird geladen");
      expect(oldSignal?.aborted).toBe(true);
      expect(getProviderRealtimeBinding()).toBeNull();
      expect(providerEnvelopeMatches(staleBinding)).toBe(false);
      expect(isRealtimeReconnectionPaused()).toBe(true);

      // Discovery now excludes the revoked workspace; it must never remount.
      await act(async () => {
        discoveryResponse.resolve(Response.json([discovery(workspaceB)]));
      });
      expect(screen.getByRole("alert").textContent).toContain(
        "nicht verfügbar",
      );
      expect(screen.queryByTestId("scope")).toBeNull();
      expect(getProviderRealtimeBinding()).toBeNull();
      expect(readCurrentWorkspace).toHaveBeenCalledTimes(2);

      unmount();
      const requestsAfterUnmount = fetch.mock.calls.length;
      act(() => requestProviderWorkspaceRebootstrap());
      expect(fetch).toHaveBeenCalledTimes(requestsAfterUnmount);
      expect(getProviderRealtimeBinding()).toBeNull();
    },
  );
});
