import {
  subscribeConversationAttention,
  type AttentionNotice,
} from "@/lib/realtime/attention";
import {
  defaultViewingSnapshotOwner,
  type ViewingSnapshotOwner,
} from "./owner";

const sessions = new WeakMap<ViewingSnapshotOwner, () => void>();

export function unbindViewingSnapshotSession(
  owner: ViewingSnapshotOwner = defaultViewingSnapshotOwner,
): void {
  sessions.get(owner)?.();
  sessions.delete(owner);
}

function bindViewingSnapshotSession(owner: ViewingSnapshotOwner): void {
  if (sessions.has(owner) || typeof window === "undefined") return;
  const refreshSubscribed = () => {
    for (const id of owner.subscribedApplicationIds())
      void owner.refetchViewingSnapshot(id);
  };
  const onFocus = () => {
    if (document.visibilityState === "visible") refreshSubscribed();
  };
  const onAttention = (notice: AttentionNotice) => {
    if (notice.refreshAllSummaries) refreshSubscribed();
    else {
      const subscribed = owner.subscribedApplicationIds();
      for (const id of notice.viewingApplicationIds)
        if (subscribed.includes(id)) void owner.refetchViewingSnapshot(id);
    }
    for (const listingId of notice.listingIds)
      owner.invalidateViewingSnapshotsForListing(listingId);
  };
  const unsubscribe = subscribeConversationAttention(onAttention);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onFocus);
  sessions.set(owner, () => {
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onFocus);
    unsubscribe();
  });
  owner.registerViewingSnapshotResetHook(() =>
    unbindViewingSnapshotSession(owner),
  );
}

export function subscribeViewingSnapshotSession(
  applicationId: string,
  listener: () => void,
  owner: ViewingSnapshotOwner = defaultViewingSnapshotOwner,
): () => void {
  bindViewingSnapshotSession(owner);
  const unsubscribe = owner.subscribeViewingSnapshot(applicationId, listener);
  return () => {
    unsubscribe();
    if (owner.subscribedApplicationIds().length === 0)
      unbindViewingSnapshotSession(owner);
  };
}
