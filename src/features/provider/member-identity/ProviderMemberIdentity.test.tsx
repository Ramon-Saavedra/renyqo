import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { ProviderMemberIdentity } from "./ProviderMemberIdentity";
import { historicalMemberIdentity } from "./adapters";
import { MEMBER_COLOR_IDS, MEMBER_INKS } from "./colors";
import { capturedMember } from "../dashboard/applicant-workflow/testing/conversation-fixture";
import { workspaceA } from "../workspaces/testing/workspace-fixture";
const viewer = { workspaceId: workspaceA, membershipId: workspaceA };
it.each(MEMBER_COLOR_IDS)(
  "renders %s with one shared ink for the decorative icon/name, neutral self and no focus stop",
  (id) => {
    const actor = capturedMember();
    if (actor.state !== "CAPTURED") throw Error("fixture");
    const identity = historicalMemberIdentity(
      { ...actor, snapshot: { ...actor.snapshot, actorColorAtTime: id } },
      viewer,
    );
    const { container } = render(
      <ProviderMemberIdentity identity={identity} />,
    );
    const ink = screen.getByText("Historischer Name").parentElement;
    expect(ink?.style.getPropertyValue("--member-ink-light")).toBe(
      MEMBER_INKS[id].light,
    );
    expect(ink?.style.getPropertyValue("--member-ink-dark")).toBe(
      MEMBER_INKS[id].dark,
    );
    expect(ink?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(ink?.querySelector("svg")?.getAttribute("fill")).toBe("none");
    expect(ink?.contains(screen.getByText("(du)"))).toBe(false);
    expect(container.querySelector("button,a,[tabindex]")).toBeNull();
  },
);
it("renders a neutral unavailable identity without inventing a member marker", () => {
  const { container } = render(
    <ProviderMemberIdentity identity={{ state: "unavailable" }} />,
  );
  expect(screen.getByText("Anbieter · Person nicht erfasst")).not.toBeNull();
  expect(container.querySelector("svg")).toBeNull();
});
