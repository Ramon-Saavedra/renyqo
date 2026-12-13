import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListingResponsibility } from "./ListingResponsibility";
import { currentMemberSchema } from "./contracts";
import {
  WorkspaceFixture,
  scopeFor,
  current,
  workspaceA,
  workspaceB,
} from "../workspaces/testing/workspace-fixture";

const member = {
  membershipId: workspaceA,
  workspaceId: workspaceA,
  displayName: "Anna Aktuell",
  colorId: "ROYAL_BLUE" as const,
};
describe("current listing responsibility", () => {
  it.each(["OWNER", "AGENT"] as const)(
    "reuses the same identity presentation for %s",
    (role) => {
      const { container } = render(
        <WorkspaceFixture scope={scopeFor(current(workspaceA, role))}>
          <ListingResponsibility member={member} />
        </WorkspaceFixture>,
      );
      expect(screen.getByText("Zuständig:")).not.toBeNull();
      expect(screen.getByText("Anna Aktuell")).not.toBeNull();
      expect(screen.getByText("(du)")).not.toBeNull();
      expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
      expect(container.querySelector("a,button,[tabindex]")).toBeNull();
    },
  );
  it("uses current names and immediately rejects a foreign workspace", () => {
    const { rerender } = render(
      <WorkspaceFixture>
        <ListingResponsibility member={member} />
      </WorkspaceFixture>,
    );
    rerender(
      <WorkspaceFixture>
        <ListingResponsibility
          member={{ ...member, displayName: "Renamed current member" }}
        />
      </WorkspaceFixture>,
    );
    expect(screen.queryByText("Anna Aktuell")).toBeNull();
    expect(screen.getByText("Renamed current member")).not.toBeNull();
    rerender(
      <WorkspaceFixture scope={scopeFor(current(workspaceB))}>
        <ListingResponsibility member={member} />
      </WorkspaceFixture>,
    );
    expect(screen.queryByText("Anna Aktuell")).toBeNull();
    expect(screen.getByText("Anbieter · Person nicht erfasst")).not.toBeNull();
  });
  it.each([
    undefined,
    null,
    { ...member, membershipId: "invalid" },
    { ...member, displayName: " " },
  ])("keeps unavailable identity neutral", (value) => {
    const parsed = currentMemberSchema.parse(value);
    const { container } = render(
      <WorkspaceFixture>
        <ListingResponsibility member={parsed} />
      </WorkspaceFixture>,
    );
    expect(screen.getByText("Anbieter · Person nicht erfasst")).not.toBeNull();
    expect(container.querySelector("svg")).toBeNull();
  });
  it("does not display a workspace identity without an authorized workspace context", () => {
    render(<ListingResponsibility member={member} />);
    expect(screen.queryByText("Anna Aktuell")).toBeNull();
  });
});
