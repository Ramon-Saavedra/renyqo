import { identityInkMeasurement } from "./member-identity-contrast.mjs";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { front } from "./team-messaging-runtime.mjs";
export async function verifyMemberInks({
  page,
  log,
  scenario,
  MEMBER_COLOR_IDS,
  MEMBER_INKS,
}) {
  const measurements = [];
  for (const id of MEMBER_COLOR_IDS) {
    const name = log.getByText("Palette-" + id, { exact: true });
    await name.scrollIntoViewIfNeeded();
    const measured = await name.evaluate(identityInkMeasurement);
    const hex = MEMBER_INKS[id][scenario.dark ? "dark" : "light"];
    const rgb = hex
      .slice(1)
      .match(/../g)
      .map((value) => parseInt(value, 16));
    assert.equal(measured.color, `rgb(${rgb.join(", ")})`);
    assert.equal(measured.stroke, measured.color);
    assert.equal(measured.hidden, "true");
    assert.equal(measured.fill, "none");
    assert.ok(measured.contrast >= 4.5, id + " contrast " + measured.contrast);
    measurements.push({ id, ...measured });
  }
  await page.emulateMedia({ forcedColors: "active" });
  const forced = await log
    .getByText("Palette-ROYAL_BLUE", { exact: true })
    .evaluate((element) => ({
      name: getComputedStyle(element).color,
      stroke: getComputedStyle(element.parentElement.querySelector("svg"))
        .stroke,
    }));
  assert.equal(forced.name, forced.stroke);
  await page.emulateMedia({ forcedColors: "none" });
  // Reflow equivalent to 200% zoom of a 1440px desktop, plus a 320px layout.
  // CSS zoom on a fixed mobile overlay is not a native browser zoom test.
  const original = page.viewportSize();
  for (const width of [720, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
      "horizontal overflow at " + width,
    );
    const long = log.getByText(
      "Alexandra-Maria Historische Mitarbeiterin mit einem sehr langen Familiennamen",
      { exact: true },
    );
    await long.scrollIntoViewIfNeeded();
    assert.ok(
      await long.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          bounds.width > 0 &&
          bounds.right <= window.innerWidth + 1 &&
          bounds.left >= 0
        );
      }),
    );
  }
  await page.setViewportSize(original);
  if (!scenario.mobile) {
    const name = page.getByText("Aktueller Name", { exact: true }).first();
    await name.waitFor({ state: "visible" });
    const control = page.getByRole("button").filter({ has: name });
    const ink = await name.evaluate(
      (element) => getComputedStyle(element).color,
    );
    await control.hover();
    assert.equal(
      await name.evaluate((element) => getComputedStyle(element).color),
      ink,
    );
    await control.focus();
    assert.equal(
      await name.evaluate((element) => getComputedStyle(element).color),
      ink,
    );
    await control.click();
    assert.equal(await control.getAttribute("aria-expanded"), "true");
    assert.equal(
      await name.evaluate((element) => getComputedStyle(element).color),
      ink,
    );
    await page.keyboard.press("Escape");
  }
  return measurements;
}
export async function verifyActivityIdentity({ page, scenario, out }) {
  const activity = page.getByRole("region", { name: "Verlauf" });
  const toggle = activity.getByRole("button", { name: /Letzter Eintrag/ });
  assert.ok((await toggle.textContent()).includes("Anna Historisch"));
  await toggle.click();
  for (const name of [
    "Anna Historisch",
    "Bruno Historisch",
    "Clara Historisch",
  ])
    await activity.getByText(name, { exact: true }).first().waitFor();
  const bruno = activity.locator('[data-activity-id="activity-bruno"]');
  assert.equal(
    (await bruno.textContent()).includes("(du)"),
    scenario.member === "33333333-3333-4333-8333-333333333333",
  );
  await activity
    .getByRole("button", { name: "Weitere laden", exact: true })
    .click();
  await activity
    .getByRole("button", { name: "Weitere laden", exact: true })
    .click();
  await activity.locator('[data-activity-id="activity-clara-page2"]').waitFor();
  await page.screenshot({
    path: path.join(out, scenario.name + "-activity.png"),
    fullPage: true,
  });
  await toggle.click();
}
export function createApplicantPrivacyHttpFixture(runtime, user) {
  const { createWorkspace, conversationPage, message, APPLICATION_ID } =
    runtime.applicant;
  const capabilities = {
    hasMessages: true,
    canCurrentUserSend: true,
    applicantRepliesEnabled: true,
    canCurrentUserManageApplicantReplies: false,
    sendBlockReason: null,
  };
  const workspace = createWorkspace({ conversationSummary: capabilities });
  const messages = [
    message(1, "APPLICANT", "Donnerstag um 17 Uhr passt mir gut."),
    message(2, "PROVIDER", "Vielen Dank. Wir freuen uns auf die Besichtigung."),
  ];
  return {
    APPLICATION_ID,
    async handleHttpRequest(req, res) {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;
      let body;
      let status = 200;
      if (pathname.endsWith("/auth/me")) {
        body = {
          ...user,
          role: "applicant",
          name: "Maria Schneider",
          companyName: null,
          providerType: null,
        };
      } else if (pathname.endsWith("/workspace")) body = workspace;
      else if (pathname.endsWith("/conversation/read"))
        body = { markedCount: 0 };
      else if (pathname.endsWith("/conversation")) {
        body = conversationPage(messages, { ...capabilities, unreadCount: 0 });
      } else if (pathname.endsWith("/csrf-token"))
        body = { csrfToken: "synthetic" };
      else if (pathname.endsWith("/document-requests")) body = [];
      else if (pathname.endsWith("/onboarding-state")) {
        body = { nextStep: "browse_listings" };
      } else if (pathname.endsWith("/notifications/unread-count")) {
        body = {
          asOf: "2026-09-27T08:00:00.000Z",
          unreadCount: 0,
          nextRevalidateAt: null,
        };
      } else if (pathname.endsWith("/notifications")) {
        body = {
          schemaVersion: 1,
          asOf: "2026-09-27T08:00:00.000Z",
          items: [],
          unreadCount: 0,
          nextRevalidateAt: null,
          nextCursor: null,
        };
      } else if (pathname.endsWith("/unread-count")) body = { unreadCount: 0 };
      else {
        status = 404;
        body = { message: "unused fixture" };
      }
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    },
  };
}

export async function verifyApplicantPrivacy({
  runtime,
  out,
  user,
  fixtureRegistry,
}) {
  const context = await runtime.browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies([
    { name: "fixture-role", value: "applicant", url: front },
  ]);
  const page = await context.newPage();
  const errors = [],
    responses = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const privacyFixture = createApplicantPrivacyHttpFixture(runtime, user);
  if (fixtureRegistry) fixtureRegistry.current = privacyFixture;
  const { APPLICATION_ID } = privacyFixture;
  const forbidden = [
    "actorMembershipId",
    "actorColorAtTime",
    "actorDisplayNameAtTime",
    "firstReader",
    "pendingPersonalReviewCount",
    "personalThroughSequence",
    "Anna Historisch",
    "Bruno Historisch",
    "Clara Historisch",
  ];
  await page.goto(
    front + "/applicant/applications/" + APPLICATION_ID + "?section=messages",
  );
  await page
    .getByText("Vielen Dank. Wir freuen uns auf die Besichtigung.", {
      exact: true,
    })
    .waitFor();
  assert.ok(
    await page.getByRole("log").getByText("Anbieter", { exact: true }).count(),
  );
  assert.equal(await page.locator("svg.lucide-hexagon").count(), 0);
  for (const text of forbidden)
    assert.equal(
      (await page.locator("body").textContent()).includes(text),
      false,
    );
  assert.deepEqual(errors, []);
  await page.screenshot({
    path: path.join(out, "applicant-privacy.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "applicant-privacy.json"),
    JSON.stringify({ fixtureOnly: true, responses, errors }, null, 2),
  );
  await context.close();
}
