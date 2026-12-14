export interface ProviderRealtimeBinding {
  readonly workspaceId: string;
  readonly membershipId: string;
}

let binding: ProviderRealtimeBinding | null = null;
let rebootstrap: (() => void) | null = null;
const listeners = new Set<() => void>();

function normalizeId(value: string): string {
  return value.toLowerCase();
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeProviderRealtimeBinding(
  listener: () => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getProviderRealtimeBinding(): ProviderRealtimeBinding | null {
  return binding;
}

export function setProviderRealtimeBinding(
  next: ProviderRealtimeBinding | null,
): void {
  const unchanged =
    binding?.workspaceId === next?.workspaceId &&
    binding?.membershipId === next?.membershipId;
  if (unchanged && (next !== null) === (binding !== null)) return;
  binding = next
    ? Object.freeze({
        workspaceId: next.workspaceId,
        membershipId: next.membershipId,
      })
    : null;
  notify();
}

export function setProviderWorkspaceRebootstrap(fn: (() => void) | null): void {
  rebootstrap = fn;
}

export function requestProviderWorkspaceRebootstrap(): void {
  rebootstrap?.();
}

export function providerEnvelopeMatches(event: {
  readonly workspaceId?: string | undefined;
  readonly membershipId?: string | undefined;
}): boolean {
  if (!binding) return false;
  if (!event.workspaceId || !event.membershipId) return false;
  return (
    normalizeId(event.workspaceId) === normalizeId(binding.workspaceId) &&
    normalizeId(event.membershipId) === normalizeId(binding.membershipId)
  );
}

export function applicantEnvelopeClean(event: {
  readonly workspaceId?: string | undefined;
  readonly membershipId?: string | undefined;
}): boolean {
  return event.workspaceId === undefined && event.membershipId === undefined;
}
