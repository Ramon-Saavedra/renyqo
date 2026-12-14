import type { GlobalAttentionRole } from "@/lib/attention/global-attention";
import { providerWorkspaceHref } from "@/features/provider/workspaces/navigation";
import { deepLinkHref, notificationDeepLink } from "@/lib/navigation/deep-link";
import type { NotificationItem } from "../api/schema";

export function notificationHref(
  role: GlobalAttentionRole,
  target: NotificationItem["target"],
  item?: NotificationItem,
): string {
  const path = deepLinkHref(role, notificationDeepLink(target));
  if (
    role === "provider" &&
    item &&
    "workspaceId" in item &&
    item.workspaceId.length > 0
  ) {
    return providerWorkspaceHref(path, item.workspaceId);
  }
  return path;
}
