import type { ApplicantWorkspace } from "./api/workspace";

/** Keeps document/activity snapshot keys stable while refreshing attention surfaces. */
export function mergeWorkspaceAttentionFields(
  current: ApplicantWorkspace,
  fresh: ApplicantWorkspace,
): ApplicantWorkspace {
  return {
    ...current,
    attention: fresh.attention,
    conversationSummary: fresh.conversationSummary,
  };
}
