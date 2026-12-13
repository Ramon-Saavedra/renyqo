"use client";
import type { CurrentMember } from "./contracts";
import { currentMemberIdentity } from "./adapters";
import { ProviderMemberIdentity } from "./ProviderMemberIdentity";
import { useMemberViewer } from "./useMemberViewer";

// One responsibility composition for the four approved listing metadata locations.
export function ListingResponsibility({
  member,
  id,
}: {
  readonly id?: string | undefined;
  readonly member?: CurrentMember | null | undefined;
}) {
  const viewer = useMemberViewer();
  return (
    <span
      id={id}
      className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-1 text-caption"
    >
      <span className="text-foreground-secondary">Zuständig:</span>
      <ProviderMemberIdentity
        identity={currentMemberIdentity(member, viewer)}
      />
    </span>
  );
}
