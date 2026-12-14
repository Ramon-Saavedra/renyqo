import { memberConversationCase } from "../fixtures/member-conversation-case.mjs";
// Production UI against synthetic HTTP fixtures; no backend or database.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { ensureE2eBuild } from "../fixtures/ensure-e2e-build.mjs";
import {
  messagingRuntime,
  loadProviderE2eFixtures,
  front,
} from "../fixtures/team-messaging-runtime.mjs";
import {
  verifyMemberInks,
  verifyActivityIdentity,
  verifyApplicantPrivacy,
} from "../fixtures/member-identity-checks.mjs";
const out = path.resolve(
  process.env.E2E_OUTPUT_DIR ?? ".tmp/task01-member-identity/browser",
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

ensureE2eBuild({ realtime: false });

const fixtures = await loadProviderE2eFixtures();
const fixtureRegistry = { current: null };
const runtime = await messagingRuntime(out, fixtures, fixtureRegistry);
const { browser, MEMBER_COLOR_IDS, MEMBER_INKS } = runtime;
const results = [];
try {
  for (const scenario of [
    {
      name: "organization-a-light",
      member: workspaceId,
      pending: 0,
      kind: "ORGANIZATION",
      dark: false,
      mobile: false,
    },
    {
      name: "organization-b-dark",
      member: colleagueId,
      pending: 20,
      kind: "ORGANIZATION",
      dark: true,
      mobile: false,
    },
    {
      name: "personal-mobile",
      member: workspaceId,
      pending: 0,
      kind: "PERSONAL",
      dark: false,
      mobile: true,
    },
    {
      name: "organization-mobile-light",
      member: colleagueId,
      pending: 20,
      kind: "ORGANIZATION",
      dark: false,
      mobile: true,
    },
    {
      name: "organization-mobile-dark",
      member: thirdMemberId,
      pending: 20,
      kind: "ORGANIZATION",
      dark: true,
      mobile: true,
    },
  ]) {
    const context = await browser.newContext({
      viewport: scenario.mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 1000 },
      colorScheme: scenario.dark ? "dark" : "light",
    });
    await context.addInitScript(
      (dark) => localStorage.setItem("theme", dark ? "dark" : "light"),
      scenario.dark,
    );
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", (error) => failures.push(error.message));
    const fixture = memberConversationCase({
      scenario,
      runtime: fixtures,
      workspaceId,
      colleagueId,
      thirdMemberId,
      user,
    });
    fixtureRegistry.current = fixture;
    const { reads, sends, unknown, releaseFirstRead } = fixture;
    await page.goto(
      `${front}/provider/applications/application-1?workspaceId=${workspaceId}&listingId=listing-1&section=messages`,
    );
    await page.getByText("Ungelesen im Team: 3", { exact: true }).waitFor();
    await page
      .getByText(`Für dich zu prüfen: ${scenario.pending}`, { exact: true })
      .waitFor();
    if (!scenario.mobile)
      await page.getByText("3 ungelesen", { exact: true }).waitFor();
    await page
      .getByRole("button", {
        name: "Nachrichten: 3 ungelesene Nachrichten",
        exact: true,
      })
      .waitFor();
    assert.equal(reads.length, 1);
    assert.deepEqual(reads[0], { throughSequence: 23 });
    const log = page.getByRole("log");
    for (const [member, name] of scenario.kind === "PERSONAL"
      ? [[workspaceId, "Anna Historisch"]]
      : [
          [workspaceId, "Anna Historisch"],
          [colleagueId, "Bruno Historisch"],
          [thirdMemberId, "Clara Historisch"],
        ]) {
      await log
        .getByText(member === scenario.member ? `${name} (du)` : name, {
          exact: true,
        })
        .waitFor();
    }
    await log
      .getByText("Anbieter · Person nicht erfasst", { exact: true })
      .waitFor();
    assert.equal(await page.getByText("Aktueller Name (du)").count(), 0);
    const inkMeasurements =
      scenario.kind !== "PERSONAL"
        ? await verifyMemberInks({
            page,
            log,
            scenario,
            MEMBER_COLOR_IDS,
            MEMBER_INKS,
          })
        : [];
    const firstReaderLabel = `Zuerst im Team gelesen von ${scenario.member === workspaceId ? "Anna Historisch (du)" : "Anna Historisch"}`;
    const readerTrigger = log
      .getByRole("button", { name: firstReaderLabel, exact: true })
      .last();
    await readerTrigger.click();
    await page
      .getByRole("dialog", { name: firstReaderLabel, exact: true })
      .waitFor();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("role") === "dialog",
    );
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await page.screenshot({
      path: path.join(out, `${scenario.name}-reader-boundary.png`),
      fullPage: false,
    });
    assert.equal(
      await page
        .getByRole("dialog", { name: firstReaderLabel, exact: true })
        .evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return [
            [bounds.left + 2, bounds.top + 2],
            [bounds.right - 2, bounds.top + 2],
            [bounds.left + 2, bounds.bottom - 2],
            [bounds.right - 2, bounds.bottom - 2],
          ].every(([x, y]) =>
            element.contains(document.elementFromPoint(x, y)),
          );
        }),
      true,
      "first-reader popover must not be clipped by the conversation scroll area",
    );
    await page.screenshot({
      path: path.join(out, `${scenario.name}-first-reader.png`),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    assert.equal(
      await readerTrigger.evaluate(
        (element) => element === document.activeElement,
      ),
      true,
    );
    await log.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: path.join(out, `${scenario.name}.png`),
      fullPage: false,
    });
    if (!scenario.mobile && scenario.kind !== "PERSONAL")
      await verifyActivityIdentity({ page, scenario, out });
    releaseFirstRead();
    await page
      .getByText("Der Lesestatus konnte nicht aktualisiert werden.", {
        exact: false,
      })
      .waitFor();
    fixture.retryRead();
    await page
      .getByRole("button", { name: "Erneut versuchen", exact: true })
      .click();
    await page.getByText("Ungelesen im Team: 0", { exact: true }).waitFor();
    await page.getByText("Für dich zu prüfen: 0", { exact: true }).waitFor();
    if (!scenario.mobile)
      await page.getByText("Keine ungelesenen", { exact: true }).waitFor();
    assert.equal(reads.length, 2);
    await log
      .getByRole("button", { name: firstReaderLabel, exact: true })
      .last()
      .waitFor();
    await page.reload();
    await page.getByText("Für dich zu prüfen: 0", { exact: true }).waitFor();
    assert.equal(reads.length, 2, "reload must not replay acknowledgements");
    const composer = page.getByRole("textbox").last();
    await composer.fill("Einmalige Browsernachricht");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await page
      .getByText("Einmalige Browsernachricht", { exact: true })
      .waitFor();
    assert.deepEqual(sends, [{ body: "Einmalige Browsernachricht" }]);
    assert.deepEqual(failures, []);
    results.push({
      ...scenario,
      inkMeasurements,
      reads,
      sends,
      pageErrors: failures,
      otherEndpoints: [...new Set(unknown)],
    });
    await context.close();
  }
  await verifyApplicantPrivacy({ runtime, out, user, fixtureRegistry });
  await writeFile(
    path.join(out, "results.json"),
    JSON.stringify({ fixtureOnly: true, results }, null, 2),
  );
  console.log(JSON.stringify({ passed: results.length, output: out }));
} catch (error) {
  for (const [index, page] of browser
    .contexts()
    .flatMap((context) => context.pages())
    .entries()) {
    await page
      .screenshot({
        path: path.join(out, `failure-${index}.png`),
        fullPage: false,
      })
      .catch(() => {});
    await writeFile(
      path.join(out, `failure-${index}.txt`),
      await page
        .locator("body")
        .innerText()
        .catch(() => "unavailable"),
    );
  }
  throw error;
} finally {
  await runtime.close();
}
