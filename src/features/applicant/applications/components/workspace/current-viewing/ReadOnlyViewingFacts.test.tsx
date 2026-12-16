import { describe, expect, it } from "vitest";
import { viewingProjection } from "@/features/viewing-workflow/snapshot/test-projection";
import { readOnlyViewingFacts } from "./ReadOnlyViewingFacts";

describe("readOnlyViewingFacts", () => {
  it("shows archived listing copy for LISTING_RETIRED closure", () => {
    const projection = viewingProjection({
      closure: {
        state: "CLOSED",
        reason: "LISTING_RETIRED",
        closedAt: "2026-10-26T08:00:00.000Z",
      },
    });
    expect(readOnlyViewingFacts(projection)).toContain(
      "Das Inserat wurde archiviert.",
    );
  });
});
