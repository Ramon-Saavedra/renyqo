import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { MEMBER_COLOR_IDS, MEMBER_INKS, memberColorSchema } from "./colors";
import { historicalMemberSchema } from "./contracts";
import {
  historicalMemberIdentity,
  currentMemberIdentity,
  memberIdentityLabel,
} from "./adapters";
import { currentWorkspaceSchema } from "../workspaces/contracts";
import {
  current,
  workspaceA,
  workspaceB,
} from "../workspaces/testing/workspace-fixture";
import {
  capturedMember,
  memberB,
} from "../dashboard/applicant-workflow/testing/conversation-fixture";
const viewer = { workspaceId: workspaceA, membershipId: workspaceA };
describe("canonical Provider member identity", () => {
  it("matches all 17 approved backend ink pairs exactly", () => {
    expect(MEMBER_COLOR_IDS).toHaveLength(17);
    expect(new Set(MEMBER_COLOR_IDS).size).toBe(17);
    expect(
      createHash("sha256")
        .update(
          JSON.stringify(
            MEMBER_COLOR_IDS.map((id) => [
              id,
              MEMBER_INKS[id].light,
              MEMBER_INKS[id].dark,
            ]),
          ),
        )
        .digest("hex"),
    ).toBe("9f32b5353ef7c19daaebc512208f1bc7b9e295b3b0b32e95f8b31d3346a3a57b");
    for (const id of MEMBER_COLOR_IDS)
      expect(memberColorSchema.parse(id)).toBe(id);
  });
  it("preserves historical name/color and recognizes self by membership only", () => {
    const original = capturedMember(workspaceA, "Nombre histórico");
    expect(historicalMemberIdentity(original, viewer)).toMatchObject({
      name: "Nombre histórico",
      colorId: "ROYAL_BLUE",
      isSelf: true,
      source: "historical",
    });
    const colleague = historicalMemberIdentity(
      capturedMember(memberB, "Nombre histórico"),
      viewer,
    );
    expect(colleague).toMatchObject({
      isSelf: false,
      colorId: "ROYAL_BLUE",
      membershipId: memberB,
    });
    expect(memberIdentityLabel(colleague)).toBe("Nombre histórico");
  });
  it.each([
    undefined,
    null,
    { state: "LEGACY_UNSNAPSHOTTED", snapshot: null },
    { state: "CAPTURED", snapshot: null },
    {
      state: "CAPTURED",
      snapshot: { ...capturedMember().snapshot, actorColorAtTime: "#ff0000" },
    },
  ])("uses a neutral fallback for missing/invalid identity", (value) => {
    expect(historicalMemberIdentity(value, viewer)).toEqual({
      state: "unavailable",
    });
  });
  it("does not render a foreign workspace actor or infer self from the same name/color", () => {
    expect(
      historicalMemberIdentity(capturedMember(), {
        workspaceId: workspaceB,
        membershipId: workspaceA,
      }),
    ).toEqual({ state: "unavailable" });
    expect(historicalMemberIdentity(capturedMember(), null)).toEqual({
      state: "unavailable",
    });
    expect(
      historicalMemberSchema.parse({
        state: "CAPTURED",
        snapshot: { ...capturedMember().snapshot, snapshotVersion: 2 },
      }),
    ).toEqual({ state: "UNAVAILABLE", snapshot: null });
  });
  it("validates current IDs and keeps unknown current colors explicitly neutral", () => {
    const identity = {
      workspaceId: workspaceA,
      membershipId: workspaceA,
      displayName: "Current name",
      colorId: "ROYAL_BLUE",
    };
    expect(currentMemberIdentity(identity, viewer)).toMatchObject({
      source: "current",
      name: "Current name",
      isSelf: true,
    });
    expect(
      currentMemberIdentity({ ...identity, membershipId: "invalid" }, viewer),
    ).toEqual({ state: "unavailable" });
    expect(
      currentMemberIdentity({ ...identity, workspaceId: workspaceB }, viewer),
    ).toEqual({ state: "unavailable" });
    expect(
      currentMemberIdentity({ ...identity, colorId: "future-color" }, viewer),
    ).toMatchObject({ name: "Current name", colorId: null });
    expect(
      currentWorkspaceSchema.parse({
        ...current(),
        membership: { ...current().membership, colorId: "sky" },
      }).membership.colorId,
    ).toBeNull();
  });
});
