import { useEffect, useMemo, useState } from "react";
import { useOptionalProviderWorkspace } from "@/features/provider/workspaces/scope-context";
import { withProviderOptions } from "@/features/provider/workspaces/request-scope";
import { listDocumentRequests } from "../api/documents";
import type {
  DocumentRequestMetadata,
  VerificationDecision,
} from "../api/verification-requirements";

// The containing WorkflowSession is already keyed by workspace/member/session.
// Guard here too so a late response never reintroduces another resource's actor.
export function useDocumentMetadata(
  applicationId: string,
  snapshotKey: string,
) {
  const scope = useOptionalProviderWorkspace();
  const options = scope?.requestOptions;
  const key = [
    scope?.key,
    scope?.current.membership.id,
    applicationId,
    snapshotKey,
  ].join(":");
  const [snapshot, setSnapshot] = useState<{
    key: string;
    rows: readonly DocumentRequestMetadata[];
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const requestOptions = withProviderOptions(options, {
      signal: controller.signal,
    });
    let cancelled = false;
    void listDocumentRequests(applicationId, requestOptions)
      .then((rows) => {
        if (!cancelled && !requestOptions?.signal?.aborted)
          setSnapshot({ key, rows });
      })
      .catch(() => {
        if (!cancelled) setSnapshot(null);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [applicationId, key, options]);
  const rows = snapshot?.key === key ? snapshot.rows : null;
  return useMemo(
    () => ({
      documentRounds: rows
        ? new Map(rows.map((row) => [row.id, row.round]))
        : null,
      documentDecisions: rows
        ? new Map<string, VerificationDecision>(
            rows.flatMap((row) =>
              row.decision ? [[row.id, row.decision] as const] : [],
            ),
          )
        : null,
    }),
    [rows],
  );
}
