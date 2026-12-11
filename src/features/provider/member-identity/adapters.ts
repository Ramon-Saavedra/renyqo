import {
  currentMemberIdentitySchema,
  historicalMemberSchema,
} from "./contracts";
import type { MemberColor } from "./colors";
import { providerMemberCopy } from "./copy";
export interface MemberViewer {
  readonly workspaceId: string;
  readonly membershipId: string;
}
export type MemberIdentity =
  | {
      readonly state: "known";
      readonly source: "current" | "historical";
      readonly workspaceId: string;
      readonly membershipId: string;
      readonly name: string;
      readonly colorId: MemberColor | null;
      readonly isSelf: boolean;
    }
  | { readonly state: "unavailable" };
const unavailable: MemberIdentity = { state: "unavailable" };
export function historicalMemberIdentity(
  value: unknown,
  viewer: MemberViewer | null,
): MemberIdentity {
  const actor = historicalMemberSchema.parse(value);
  if (
    actor.state !== "CAPTURED" ||
    !viewer ||
    actor.snapshot.actorWorkspaceId !== viewer.workspaceId
  )
    return unavailable;
  const s = actor.snapshot;
  return {
    state: "known",
    source: "historical",
    workspaceId: s.actorWorkspaceId,
    membershipId: s.actorMembershipId,
    name: s.actorDisplayNameAtTime,
    colorId: s.actorColorAtTime,
    isSelf: s.actorMembershipId === viewer.membershipId,
  };
}
export function currentMemberIdentity(
  value: unknown,
  viewer: MemberViewer | null,
): MemberIdentity {
  const parsed = currentMemberIdentitySchema.safeParse(value);
  if (
    !parsed.success ||
    !viewer ||
    parsed.data.workspaceId !== viewer.workspaceId
  )
    return unavailable;
  const member = parsed.data;
  return {
    state: "known",
    source: "current",
    workspaceId: member.workspaceId,
    membershipId: member.membershipId,
    name: member.displayName,
    colorId: member.colorId,
    isSelf: member.membershipId === viewer.membershipId,
  };
}
export function memberIdentityLabel(identity: MemberIdentity): string {
  return identity.state === "known"
    ? identity.name + (identity.isSelf ? " " + providerMemberCopy.self : "")
    : providerMemberCopy.unavailable;
}
