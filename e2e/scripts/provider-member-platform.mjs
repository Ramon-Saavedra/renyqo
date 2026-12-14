// Production frontend with synthetic HTTP, never a real backend/DB validation.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  messagingRuntime,
  loadProviderE2eFixtures,
  api,
  front,
} from "../fixtures/team-messaging-runtime.mjs";
import {
  platformCase,
  workspaceId,
  members,
} from "../fixtures/member-platform-case.mjs";
import { identityInkMeasurement } from "../fixtures/member-identity-contrast.mjs";
import { ensureE2eBuild } from "../fixtures/ensure-e2e-build.mjs";
ensureE2eBuild({ realtime: false });
const out = path.resolve(
  process.env.E2E_OUTPUT_DIR ?? ".tmp/task03-identity/browser",
);
const probe = process.argv.includes("--contrast-probe");
const resilience = process.argv.includes("--resilience");
const user = {
  id: workspaceId,
  name: "Anna Keller",
  email: "synthetic@example.invalid",
  role: "provider",
  providerType: "company",
  companyName: "Hausverwaltung am Park",
};
await mkdir(out, { recursive: true });
const fixtures = await loadProviderE2eFixtures();
const fixtureRegistry = { current: null };
const runtime = await messagingRuntime(out, fixtures, fixtureRegistry);
const results = [];
const variants =
  probe || resilience
    ? [{ name: "desktop-dark", width: 1440, height: 1000, dark: true }]
    : [1440, 820, 390].flatMap((width, i) =>
        [false, true].map((dark) => ({
          name:
            ["desktop", "tablet", "mobile"][i] +
            "-" +
            (dark ? "dark" : "light"),
          width,
          height: i === 0 ? 1000 : i === 1 ? 1180 : 844,
          dark,
        })),
      );
const twoFrames = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
try {
  for (const variant of variants) {
    const context = await runtime.browser.newContext({
      viewport: { width: variant.width, height: variant.height },
      colorScheme: variant.dark ? "dark" : "light",
    });
    await context.addInitScript(
      (dark) => localStorage.setItem("theme", dark ? "dark" : "light"),
      variant.dark,
    );
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const fixture = platformCase(runtime, user);
    fixtureRegistry.current = fixture;
    await page.route(api + "/**", fixture.respond);
    const palette = {
      ids: runtime.MEMBER_COLOR_IDS,
      inks: runtime.MEMBER_INKS,
    };
    async function check(surface, root) {
      await root.waitFor({ state: "visible" });
      await root.scrollIntoViewIfNeeded();
      await twoFrames(page);
      if (resilience) {
        await page.setViewportSize({
          width: variant.width - 24,
          height: variant.height,
        });
        await twoFrames(page);
        const resized = await root
          .locator('span[style*="--member-ink-light"] > span:visible')
          .evaluateAll((nodes) =>
            nodes.map((e) => ({
              width: e.getBoundingClientRect().width,
              overflow: e.scrollWidth > e.clientWidth + 1,
            })),
          );
        assert.ok(
          resized.length > 0 &&
            resized.every((e) => e.width >= 24 && !e.overflow),
          surface + " resize reflow",
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth + 1,
          ),
          false,
        );
        await page.setViewportSize({
          width: variant.width,
          height: variant.height,
        });
        await twoFrames(page);
      }
      const name = root
        .locator('span[style*="--member-ink-light"] > span:visible')
        .first();
      await name.waitFor();
      const labels = await root
        .locator('span[style*="--member-ink-light"] > span:visible')
        .evaluateAll((nodes) =>
          nodes.map((n) => ({
            name: n.textContent,
            width: n.getBoundingClientRect().width,
            height: n.getBoundingClientRect().height,
            overflow: n.scrollWidth > n.clientWidth + 1,
          })),
        );
      assert.ok(
        labels.every((n) => n.width >= 24 && !n.overflow),
        surface +
          " collapsed or overflowing member names " +
          JSON.stringify(labels),
      );
      const measurements = await name.evaluate(identityInkMeasurement, palette);
      const geometry = await root.evaluate((element) => ({
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
        globalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      }));
      assert.equal(
        geometry.globalOverflow,
        false,
        surface + " horizontal page overflow",
      );
      for (const measurement of measurements) {
        assert.equal(measurement.stroke, measurement.color);
        assert.equal(measurement.fill, "none");
        assert.equal(measurement.hidden, "true");
      }
      await page.screenshot({
        path: path.join(out, variant.name + "-" + surface + ".png"),
        fullPage: true,
      });
      const result = {
        variant: variant.name,
        surface,
        geometry,
        measurements,
        minimumContrast: Math.min(...measurements.map((m) => m.contrast)),
      };
      results.push(result);
      if (!probe)
        assert.ok(
          result.minimumContrast >= 4.5,
          surface + " contrast " + result.minimumContrast,
        );
    }
    await page.goto(front + "/provider/listings?workspaceId=" + workspaceId);
    const row = page.locator('article[data-status="published"]').first();
    await check("listing-row", row);
    for (const member of members)
      await page
        .locator("article")
        .getByText(member.displayName, { exact: true })
        .first()
        .waitFor();
    const retired = page.locator('article[data-status="retired"]');
    await check("archived-row", retired);
    const activeTitle = await row
      .locator("h3")
      .evaluate((e) => getComputedStyle(e).color);
    const archivedTitle = await retired
      .locator("h3")
      .evaluate((e) => getComputedStyle(e).color);
    assert.notEqual(
      activeTitle,
      archivedTitle,
      "archived semantic title color",
    );
    assert.ok((await retired.innerText()).includes("ARCHIVIERT"));
    for (const [label, target] of [
      ["active", row],
      ["archived", retired],
    ]) {
      assert.equal(
        await target.evaluate((e) => getComputedStyle(e).opacity),
        "1",
      );
      await target.hover();
      await check(label + "-hover", target);
      await target.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await target.evaluate((e) => e === document.activeElement),
        true,
      );
      assert.equal(
        await target.evaluate((e) => e.matches(":focus-visible")),
        true,
      );
      await check(label + "-focus", target);
    }
    await page.goto(
      front +
        "/provider/listings?workspaceId=" +
        workspaceId +
        "&selected=" +
        fixture.listings[3].id,
    );
    await retired.waitFor();
    assert.ok(
      (await retired.getAttribute("class")).includes("ring-primary-tint"),
    );
    await check("archived-selected", retired);
    if (!probe) {
      await page.goto(
        front +
          "/provider/listings/" +
          fixture.listings[2].id +
          "?workspaceId=" +
          workspaceId,
      );
      await check(
        "listing-detail",
        page
          .getByRole("heading", {
            name: fixture.listings[2].title,
            exact: true,
          })
          .locator("..")
          .locator(".."),
      );
      await page.goto(
        front +
          "/provider/dashboard?workspaceId=" +
          workspaceId +
          "&listingId=" +
          fixture.listings[2].id,
      );
      const selected = page
        .locator("section")
        .filter({
          has: page.getByRole("heading", {
            name: fixture.listings[2].title,
            exact: true,
          }),
        })
        .first();
      await check("selected-object", selected);
      await page
        .getByRole("button", {
          name: new RegExp("^Vorschau zu " + fixture.listings[2].title),
        })
        .click();
      const preview = page.getByRole("dialog", {
        name: new RegExp("^Vorschau zu"),
      });
      await check("matrix-preview", preview);
      await page.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });
      await page.goto(
        front +
          "/provider/applications/application-1?workspaceId=" +
          workspaceId +
          "&section=documents",
      );
      const documents = page.locator('[data-section="documents"]');
      await documents.getByText("Anna Sommer", { exact: true }).waitFor();
      await check("document-decision", documents);
      for (const name of [
        "Anna Sommer",
        members[1].displayName,
        members[2].displayName,
      ])
        await documents.getByText(name, { exact: true }).waitFor();
      assert.ok(fixture.metadataCalls.length >= 1);
      assert.ok(
        fixture.metadataCalls.length <= 2,
        "unexpected repeated metadata loads",
      );
      assert.ok(
        fixture.metadataCalls.every((c) => c.workspace === workspaceId),
      );
      assert.ok(
        !fixture.requests.some(
          (c) => c.path.includes("/team") || c.path.includes("/member-lookup"),
        ),
      );
      assert.deepEqual(errors, []);
      if (resilience) {
        const forcedName = documents
          .locator('span[style*="--member-ink-light"] > span:visible')
          .first();
        await page.emulateMedia({ forcedColors: "active" });
        const forced = await forcedName.evaluate((e) => ({
          name: getComputedStyle(e).color,
          stroke: getComputedStyle(e.parentElement.querySelector("svg")).stroke,
        }));
        assert.equal(forced.name, forced.stroke);
        await page.emulateMedia({ forcedColors: "none" });
        for (const mode of ["missing", "foreign"]) {
          fixture.setIdentityMode(mode);
          await page.goto(
            front +
              "/provider/listings/" +
              fixture.listings[2].id +
              "?workspaceId=" +
              workspaceId,
          );
          const detail = page
            .getByRole("heading", {
              name: fixture.listings[2].title,
              exact: true,
            })
            .locator("..")
            .locator("..");
          await detail
            .getByText("Anbieter · Person nicht erfasst", { exact: true })
            .waitFor();
          assert.equal(
            await detail
              .getByText(members[2].displayName, { exact: true })
              .count(),
            0,
          );
        }
        fixture.setDecisionMode("legacy");
        await page.goto(
          front +
            "/provider/applications/application-1?workspaceId=" +
            workspaceId +
            "&section=documents",
        );
        await documents
          .getByText("Anbieter · Person nicht erfasst", { exact: true })
          .first()
          .waitFor();
        assert.equal(
          await documents
            .getByText("Anbieter · Person nicht erfasst", { exact: true })
            .count(),
          3,
        );
        assert.equal(
          await documents.getByText("Anna Sommer", { exact: true }).count(),
          0,
        );
        await page.screenshot({
          path: path.join(out, "legacy-decisions.png"),
          fullPage: true,
        });
      }
    }
    await context.close();
  }
} finally {
  await writeFile(
    path.join(out, "results.json"),
    JSON.stringify({ synthetic: true, probe, results }, null, 2),
  );
  await Promise.all(
    runtime.browser.contexts().flatMap((c) =>
      c.pages().map(async (p) => {
        await p
          .screenshot({ path: path.join(out, "last-page.png"), fullPage: true })
          .catch(() => {});
        await writeFile(
          path.join(out, "last-page.txt"),
          await p
            .locator("body")
            .innerText()
            .catch(() => "closed"),
        );
      }),
    ),
  );
  await runtime.close();
}
console.log(
  JSON.stringify({
    synthetic: true,
    probe,
    surfaces: results.map((r) => ({
      variant: r.variant,
      surface: r.surface,
      minimumContrast: r.minimumContrast,
    })),
  }),
);
