import { verifyRealtimeRecovery } from "../fixtures/realtime-recovery-checks.mjs";
// Synthetic Provider realtime: HTTP fixtures + Socket.IO on 127.0.0.1:43119.
// Synthetic frontend socket handling; does not establish Phase 07 Cross-Stack
// acceptance (--suite phase3b). Task 06 is the historical implementation milestone.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { memberConversationCase } from "../fixtures/member-conversation-case.mjs";
import { ensureE2eBuild } from "../fixtures/ensure-e2e-build.mjs";
import {
  front,
  loadProviderE2eFixtures,
  providerRealtimeRuntime,
} from "../fixtures/provider-realtime-runtime.mjs";

const out = path.resolve(
  process.env.E2E_OUTPUT_DIR ?? ".tmp/task05-provider-realtime/browser",
);
const workspaceId = "11111111-1111-4111-8111-111111111111";
const colleagueId = "33333333-3333-4333-8333-333333333333";
const thirdMemberId = "44444444-4444-4444-8444-444444444444";
const user = {
  id: workspaceId,
  name: "Aktueller Name",
  email: "synthetic@example.invalid",
  role: "provider",
  providerType: "company",
  companyName: "Organisation A",
};

ensureE2eBuild({ realtime: true });

const scenario = {
  name: "realtime-core",
  member: workspaceId,
  pending: 5,
  kind: "ORGANIZATION",
  dark: false,
  mobile: false,
};

const fixtures = await loadProviderE2eFixtures();
const createFixture = () =>
  memberConversationCase({
    scenario,
    runtime: fixtures,
    workspaceId,
    colleagueId,
    thirdMemberId,
    user,
  });

const runtime = await providerRealtimeRuntime(out, user, createFixture());
const results = [];
const browser = runtime.browser;

try {
  const viewports = [
    {
      name: "desktop-light",
      width: 1440,
      height: 1000,
      dark: false,
      mobile: false,
      exerciseRealtime: true,
    },
    {
      name: "desktop-dark",
      width: 1440,
      height: 1000,
      dark: true,
      mobile: false,
    },
    {
      name: "tablet-light",
      width: 834,
      height: 1112,
      dark: false,
      mobile: false,
    },
    {
      name: "tablet-dark",
      width: 834,
      height: 1112,
      dark: true,
      mobile: false,
    },
    {
      name: "mobile-light",
      width: 390,
      height: 844,
      dark: false,
      mobile: true,
    },
    {
      name: "mobile-dark",
      width: 390,
      height: 844,
      dark: true,
      mobile: true,
    },
    {
      name: "intermediate-resize-light",
      width: 820,
      height: 900,
      dark: false,
      mobile: false,
    },
    {
      name: "intermediate-resize-dark",
      width: 820,
      height: 900,
      dark: true,
      mobile: false,
    },
  ];

  for (const view of viewports) {
    const fixture = createFixture();
    runtime.setFixture(fixture);
    const context = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      colorScheme: view.dark ? "dark" : "light",
    });
    await context.addInitScript(
      (dark) => localStorage.setItem("theme", dark ? "dark" : "light"),
      view.dark,
    );
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", (error) => failures.push(error.message));

    const applicationUrl = `${front}/provider/applications/application-1?workspaceId=${workspaceId}&listingId=listing-1&section=messages`;
    const socketPromise = view.exerciseRealtime
      ? page.waitForEvent("websocket", {
          predicate: (socket) => socket.url().includes("/socket.io"),
          timeout: 60_000,
        })
      : null;

    await page.goto(applicationUrl);
    await page
      .getByText("Ungelesen im Team: 3", { exact: true })
      .waitFor({ timeout: 20_000 });
    await page
      .getByText(`Für dich zu prüfen: ${scenario.pending}`, { exact: true })
      .waitFor();
    if (view.exerciseRealtime) {
      const workspaceFetchesBefore = fixture.metrics.workspaceFetches;
      const activityFetchesBefore = fixture.metrics.activityFetches;
      await socketPromise;
      await runtime.waitForSocket(10_000);
      await page.waitForFunction(
        () => Boolean(window.renyqoRealtimeBrowserE2e),
        null,
        { timeout: 10_000 },
      );
      fixture.receiveApplicantMessage();
      runtime.emitDomainEvent({
        eventId: "evt-d1-message-1",
        schemaVersion: 1,
        occurredAt: "2026-09-27T08:05:00.000Z",
        type: "conversation.message.created",
        applicationId: "application-1",
        conversationId: "conversation-1",
        workspaceId,
        membershipId: workspaceId,
        payload: { messageId: "message-live-1", messageSequence: 46 },
      });
      await page.waitForTimeout(900);
      assert.ok(
        fixture.metrics.workspaceFetches > workspaceFetchesBefore,
        "D1 hint should refetch workspace attention",
      );
      assert.equal(
        fixture.metrics.activityFetches,
        activityFetchesBefore,
        "message hint must not reload activity history",
      );

      fixture.setNotificationUnread(7);
      runtime.emitDomainEvent({
        eventId: "evt-notify-1",
        schemaVersion: 1,
        occurredAt: "2026-09-27T08:06:00.000Z",
        type: "notifications.changed",
        userId: workspaceId,
        workspaceId,
        membershipId: workspaceId,
        payload: {},
      });
      await page.waitForTimeout(900);
      await page
        .getByRole("button", {
          name: "Benachrichtigungen: 7 ungelesene Benachrichtigungen",
        })
        .waitFor({ timeout: 10_000 });

      await page.getByText("Ungelesen im Team: 4", { exact: true }).waitFor();
      await page.getByText("4 ungelesen", { exact: true }).waitFor();
      await page
        .getByRole("button", {
          name: "Nachrichten: 4 ungelesene Nachrichten",
          exact: true,
        })
        .waitFor();
      const attentionBefore = fixture.metrics.attentionFetches;
      const convBefore = fixture.metrics.conversationFetches;
      fixture.acknowledgePersonalHistory();
      runtime.emitDomainEvent({
        eventId: "evt-d2-review-1",
        schemaVersion: 1,
        occurredAt: "2026-09-27T08:07:00.000Z",
        type: "conversation.member-review.changed",
        applicationId: "application-1",
        conversationId: "conversation-1",
        workspaceId,
        membershipId: workspaceId,
        payload: { membershipId: workspaceId, throughSequence: 20 },
      });
      await page.waitForTimeout(900);
      assert.ok(
        fixture.metrics.conversationFetches > convBefore,
        "D2 hint should catch up open conversation",
      );

      assert.equal(
        fixture.metrics.attentionFetches,
        attentionBefore,
        "D2 must not refresh shared attention",
      );
      await page.getByText("Ungelesen im Team: 4", { exact: true }).waitFor();
      await page.getByText("Für dich zu prüfen: 0", { exact: true }).waitFor();
      const viewingBefore = fixture.metrics.viewingFetches;
      runtime.emitDomainEvent({
        eventId: "evt-viewing-1",
        schemaVersion: 1,
        occurredAt: "2026-09-27T08:08:00.000Z",
        type: "application.viewing.changed",
        applicationId: "application-1",
        workspaceId,
        membershipId: workspaceId,
        payload: { listingId: "listing-1", workflowId: "workflow-1" },
      });
      await page.waitForTimeout(600);
      assert.ok(
        fixture.metrics.viewingFetches > viewingBefore,
        "viewing hint must refetch its authorized projection",
      );
      const isolatedBefore = { ...fixture.metrics };
      runtime.emitDomainEvent({
        eventId: "foreign-workspace",
        schemaVersion: 1,
        occurredAt: "2026-09-27T08:09:00.000Z",
        type: "conversation.message.created",
        applicationId: "application-1",
        conversationId: "conversation-1",
        workspaceId: "22222222-2222-4222-8222-222222222222",
        membershipId: "22222222-2222-4222-8222-222222222222",
        payload: { messageId: "foreign", messageSequence: 99 },
      });
      await page.waitForTimeout(400);
      assert.deepEqual(
        fixture.metrics,
        isolatedBefore,
        "foreign envelopes must not trigger refetch",
      );
    }

    if (view.name.startsWith("intermediate-resize")) {
      for (const width of [1024, 720, 820]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth + 1,
          ),
          false,
          "live resize must not overflow",
        );
        await page.screenshot({
          path: path.join(out, view.name + "-" + width + ".png"),
          fullPage: false,
        });
      }
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    assert.deepEqual(failures, [], "browser must not report uncaught errors");
    assert.deepEqual(
      fixture.unknown,
      [],
      "all requested synthetic endpoints must be explicit",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    await page.screenshot({
      path: path.join(out, view.name + ".png"),
      fullPage: false,
    });

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await page.waitForTimeout(100);
    await page.screenshot({
      path: path.join(out, `${view.name}-bottom.png`),
      fullPage: false,
    });

    results.push({
      ...view,
      pageErrors: failures,
      metrics: { ...fixture.metrics },
      unknown: [...new Set(fixture.unknown)],
    });
    await context.close();
  }

  results.push(
    ...(await verifyRealtimeRecovery({
      runtime,
      out,
      front,
      workspaceId,
      createFixture,
    })),
  );

  await writeFile(
    path.join(out, "results.json"),
    JSON.stringify(
      {
        syntheticRealtime: true,
        crossStack: false,
        results,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ passed: true, output: out, scenarios: results.length }),
  );
} finally {
  await runtime.close();
}
