import { describe, it, expect } from "vitest";
import { providerMessageEntry } from "./message-presentation";
import {
  applicantMessage,
  capturedMember,
  memberB,
} from "./testing/conversation-fixture";
import { workspaceA } from "@/features/provider/workspaces/testing/workspace-fixture";
const viewer = { workspaceId: workspaceA, membershipId: workspaceA };
describe("historical Provider presentation", () => {
  it("distinguishes the actual authenticated member from colleagues without looking up today's owner or name", () => {
    const own = {
      ...applicantMessage(),
      senderType: "PROVIDER" as const,
      sender: capturedMember(),
    };
    expect(providerMessageEntry(own, "Applicant", viewer)).toMatchObject({
      author: "Historischer Name (du)",
    });
    expect(
      providerMessageEntry(
        { ...own, sender: capturedMember(memberB, "Frühere Kollegin") },
        "Applicant",
        viewer,
      ),
    ).toMatchObject({ author: "Frühere Kollegin" });
  });
  it("never attributes legacy, absent or foreign-workspace snapshots to the current user", () => {
    const message = { ...applicantMessage(), senderType: "PROVIDER" as const };
    for (const sender of [
      undefined,
      { state: "LEGACY_UNSNAPSHOTTED" as const, snapshot: null },
      capturedMember(),
    ]) {
      expect(
        providerMessageEntry(
          { ...message, ...(sender ? { sender } : {}) },
          "Applicant",
          null,
        ),
      ).toMatchObject({ author: "Anbieter · Person nicht erfasst" });
    }
    expect(
      providerMessageEntry(
        { ...message, sender: capturedMember() },
        "Applicant",
        { ...viewer, workspaceId: memberB },
      ),
    ).toMatchObject({ author: "Anbieter · Person nicht erfasst" });
  });
  it("shows immutable first reader independently of the current member's review", () => {
    expect(
      providerMessageEntry(applicantMessage(), "Applicant", {
        ...viewer,
        membershipId: memberB,
      }),
    ).toMatchObject({
      author: "Applicant",
      receipt: "Zuerst im Team gelesen von Historischer Name",
    });
    expect(
      providerMessageEntry(
        { ...applicantMessage(), readAt: null },
        "Applicant",
        viewer,
      ),
    ).not.toHaveProperty("receipt");
  });
});
