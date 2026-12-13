import { z } from "zod";
import { memberColorSchema } from "./colors";
export const memberSnapshotSchema = z
  .object({
    snapshotVersion: z.literal(1),
    actorUserId: z.string().uuid(),
    actorMembershipId: z.string().uuid(),
    actorWorkspaceId: z.string().uuid(),
    actorRoleAtTime: z.enum(["OWNER", "AGENT"]),
    actorDisplayNameAtTime: z
      .string()
      .min(1)
      .refine((name) => name.trim().length > 0),
    actorColorAtTime: memberColorSchema,
    capturedAt: z.string().datetime(),
  })
  .strict();
const wireHistoricalMemberSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("CAPTURED"), snapshot: memberSnapshotSchema }),
  z.object({ state: z.literal("LEGACY_UNSNAPSHOTTED"), snapshot: z.null() }),
]);
// Unsupported/malformed identity is not evidence. Preserve the domain record,
// discard the unvalidated name/color, and render an explicit neutral fallback.
export const historicalMemberSchema = z.unknown().transform((value) => {
  const parsed = wireHistoricalMemberSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : { state: "UNAVAILABLE" as const, snapshot: null };
});
export type HistoricalMember = z.infer<typeof historicalMemberSchema>;
export const currentMemberIdentitySchema = z.object({
  workspaceId: z.string().uuid(),
  membershipId: z.string().uuid(),
  displayName: z.string().trim().min(1),
  colorId: memberColorSchema.nullable().catch(null),
});
export type CurrentMember = z.infer<typeof currentMemberIdentitySchema>;
// Invalid presentation must not invalidate an otherwise authorized listing.
export const currentMemberSchema = currentMemberIdentitySchema
  .nullable()
  .catch(null);
