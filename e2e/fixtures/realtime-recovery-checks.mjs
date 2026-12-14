import assert from "node:assert/strict";
import path from "node:path";

/** Real middleware rejection is primary evidence; bridge simulation is complementary. */
export async function verifyRealtimeRecovery({
  runtime,
  out,
  front,
  workspaceId,
  createFixture,
}) {
  const results = [];
  for (const actual of [true, false]) {
    runtime.setFixture(createFixture());
    runtime.setHandshakeFailures(actual ? 5 : 0);
    const context = await runtime.browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    const startAttempts = runtime.handshakeAttempts();
    const name = actual
      ? "actual-handshake-threshold-recovery"
      : "simulated-handshake-recovery";
    try {
      await page.goto(
        `${front}/provider/applications/application-1?workspaceId=${workspaceId}&listingId=listing-1&section=messages`,
      );
      await page.getByText("Ungelesen im Team: 3", { exact: true }).waitFor();
      await page.waitForFunction(() =>
        Boolean(window.renyqoRealtimeBrowserE2e),
      );
      if (!actual) {
        await runtime.waitForSocket();
        await page.evaluate(() =>
          window.renyqoRealtimeBrowserE2e.simulateTransientHandshakeLimit(),
        );
      }
      await page.waitForFunction(
        () => window.renyqoRealtimeBrowserE2e?.isReconnectionPaused() === true,
        null,
        { timeout: 45_000 },
      );
      assert.equal(
        await page.evaluate(() =>
          window.renyqoRealtimeBrowserE2e.transientHandshakeFailures(),
        ),
        5,
      );
      if (actual) {
        assert.equal(runtime.handshakeAttempts() - startAttempts, 5);
        await page.waitForTimeout(1500);
        assert.equal(
          runtime.handshakeAttempts() - startAttempts,
          5,
          "paused production client must stop retrying",
        );
      }
      runtime.setHandshakeFailures(0);
      const connected = runtime.waitForSocket(30_000);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await connected;
      await page.waitForFunction(
        () =>
          window.renyqoRealtimeBrowserE2e?.isReconnectionPaused() === false &&
          window.renyqoRealtimeBrowserE2e?.transientHandshakeFailures() === 0,
      );
      if (actual) assert.equal(runtime.handshakeAttempts() - startAttempts, 6);
      await page.screenshot({
        path: path.join(out, `${name}.png`),
        fullPage: false,
      });
      results.push({
        name,
        actualMiddleware: actual,
        failedHandshakes: actual ? 5 : null,
        totalAttempts: runtime.handshakeAttempts() - startAttempts,
        recovered: true,
      });
    } catch (error) {
      await page
        .screenshot({
          path: path.join(out, `${name}-failure.png`),
          fullPage: false,
        })
        .catch(() => {});
      throw error;
    } finally {
      await context.close();
    }
  }
  return results;
}
