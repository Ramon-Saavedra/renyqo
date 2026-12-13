import { z } from "zod";
import { apiGet, type ApiRequestOptions } from "@/lib/api/client";
import { historicalMemberSchema } from "@/features/provider/member-identity/contracts";
import { WorkspaceContractError } from "./workspace";

const decisionSchema = z.object({
  id: z.string().min(1),
  outcome: z.enum(["SATISFIED", "NOT_SATISFIED", "WAIVED"]),
  decidedAt: z.string().datetime(),
  actor: historicalMemberSchema,
});
export type VerificationDecision = z.infer<typeof decisionSchema>;
const requestSchema = z.object({
  id: z.string().min(1),
  round: z.number().int().positive(),
  decision: decisionSchema.nullish().catch(null),
});
const pageSchema = z.object({
  items: z.array(requestSchema),
  pagination: z.object({
    limit: z.number().int().positive(),
    hasMore: z.boolean(),
    nextCursor: z.string().nullable(),
  }),
});
export interface DocumentRequestMetadata {
  readonly id: string;
  readonly round: number;
  readonly decision?: VerificationDecision | null;
}

// Replaces the old rounds-only request: one resource-scoped batch per page,
// never a lookup per document or member. ALL retains historical round labels.
export async function listVerificationRequirements(
  applicationId: string,
  options?: ApiRequestOptions,
): Promise<readonly DocumentRequestMetadata[]> {
  const requests = new Map<string, DocumentRequestMetadata>();
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    options?.signal?.throwIfAborted();
    const params = new URLSearchParams({ limit: "100", lifecycleState: "ALL" });
    if (cursor) params.set("cursor", cursor);
    const parsed = pageSchema.safeParse(
      await apiGet<unknown>(
        `/api/v1/provider/applications/${encodeURIComponent(applicationId)}/verification-requirements?${params}`,
        options,
      ),
    );
    if (!parsed.success) throw new WorkspaceContractError();
    for (const row of parsed.data.items) {
      if (!requests.has(row.id))
        requests.set(row.id, { ...row, decision: row.decision ?? null });
    }
    const page = parsed.data.pagination;
    cursor = page.hasMore ? page.nextCursor : null;
    if (page.hasMore && (!cursor || seen.has(cursor)))
      throw new WorkspaceContractError();
    if (cursor) seen.add(cursor);
  } while (cursor);
  return [...requests.values()];
}
