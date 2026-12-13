import type { VerificationDecision } from "../api/verification-requirements";
import { historicalMemberIdentity } from "@/features/provider/member-identity/adapters";
import { ProviderMemberIdentity } from "@/features/provider/member-identity/ProviderMemberIdentity";
import { useMemberViewer } from "@/features/provider/member-identity/useMemberViewer";
import { formatWorkflowTimestamp } from "../format-timestamp";

const OUTCOME_LABEL: Record<VerificationDecision["outcome"], string> = {
  SATISFIED: "Erfüllt",
  NOT_SATISFIED: "Nicht erfüllt",
  WAIVED: "Erlassen",
};

// A verification decision is distinct from the existing file acknowledgement.
export function DocumentDecisionMetadata({
  decision,
}: {
  readonly decision: VerificationDecision | null | undefined;
}) {
  const viewer = useMemberViewer();
  if (!decision) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-0.5">
      <span className="text-foreground-secondary">
        Entscheidung: {OUTCOME_LABEL[decision.outcome]} ·
      </span>
      <ProviderMemberIdentity
        identity={historicalMemberIdentity(decision.actor, viewer)}
      />
      <time dateTime={decision.decidedAt} className="text-foreground-tertiary">
        {formatWorkflowTimestamp(decision.decidedAt)}
      </time>
    </span>
  );
}
