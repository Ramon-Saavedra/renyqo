import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DocumentDecisionMetadata } from "./DocumentDecisionMetadata";
import { capturedMember, at, memberB } from "../testing/conversation-fixture";
import {
  WorkspaceFixture,
  scopeFor,
  current,
  workspaceA,
  workspaceB,
} from "@/features/provider/workspaces/testing/workspace-fixture";
import type { VerificationDecision } from "../api/verification-requirements";
const decision: VerificationDecision = {
  id: "decision",
  outcome: "SATISFIED",
  decidedAt: at,
  actor: capturedMember(workspaceA, "Anna Historisch"),
};
describe("historical verification attribution", () => {
  it.each([
    ["SATISFIED", "Erfüllt"],
    ["NOT_SATISFIED", "Nicht erfüllt"],
    ["WAIVED", "Erlassen"],
  ] as const)(
    "keeps %s distinct from file acknowledgement",
    (outcome, label) => {
      const { container } = render(
        <WorkspaceFixture>
          <DocumentDecisionMetadata decision={{ ...decision, outcome }} />
        </WorkspaceFixture>,
      );
      expect(screen.getByText("Entscheidung: " + label + " ·")).not.toBeNull();
      expect(screen.getByText("Anna Historisch")).not.toBeNull();
      expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
        at,
      );
      expect(container.querySelector("time")?.className).toContain(
        "text-foreground-tertiary",
      );
      expect(screen.getByText("11.12.2026 · 13:00")).not.toBeNull();
      expect(container.querySelector("button,a,[tabindex]")).toBeNull();
    },
  );
  it("preserves the captured name and membership even when the viewer's role changes", () => {
    const { rerender } = render(
      <WorkspaceFixture>
        <DocumentDecisionMetadata decision={decision} />
      </WorkspaceFixture>,
    );
    const next = current(workspaceA, "AGENT");
    next.membership.id = memberB;
    rerender(
      <WorkspaceFixture scope={scopeFor(next)}>
        <DocumentDecisionMetadata decision={decision} />
      </WorkspaceFixture>,
    );
    expect(screen.getByText("Anna Historisch")).not.toBeNull();
    expect(screen.queryByText("(du)")).toBeNull();
  });
  it.each(["LEGACY_UNSNAPSHOTTED", "UNAVAILABLE"] as const)(
    "does not invent %s attribution",
    (state) => {
      const { container } = render(
        <WorkspaceFixture>
          <DocumentDecisionMetadata
            decision={{ ...decision, actor: { state, snapshot: null } }}
          />
        </WorkspaceFixture>,
      );
      expect(
        screen.getByText("Anbieter · Person nicht erfasst"),
      ).not.toBeNull();
      expect(container.querySelector("svg")).toBeNull();
    },
  );
  it("suppresses foreign actors and missing decisions", () => {
    const { rerender } = render(
      <WorkspaceFixture scope={scopeFor(current(workspaceB))}>
        <DocumentDecisionMetadata decision={decision} />
      </WorkspaceFixture>,
    );
    expect(screen.queryByText("Anna Historisch")).toBeNull();
    rerender(<DocumentDecisionMetadata decision={null} />);
    expect(screen.queryByText(/Entscheidung:/)).toBeNull();
  });
});
