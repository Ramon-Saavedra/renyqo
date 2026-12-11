import type { CSSProperties } from "react";
import { Hexagon } from "lucide-react";
import { AppIcon } from "@/components/ui/icon/AppIcon";
import { cn } from "@/lib/utils/cn";
import { MEMBER_INKS } from "./colors";
import type { MemberIdentity } from "./adapters";
import { providerMemberCopy } from "./copy";
import styles from "./ProviderMemberIdentity.module.css";
type InkStyle = CSSProperties & {
  "--member-ink-light"?: string;
  "--member-ink-dark"?: string;
};
export function ProviderMemberIdentity({
  identity,
  showSelf = true,
  className,
}: {
  readonly identity: MemberIdentity;
  readonly showSelf?: boolean;
  readonly className?: string;
}) {
  if (identity.state !== "known")
    return (
      <span className={cn("text-foreground-secondary", className)}>
        {providerMemberCopy.unavailable}
      </span>
    );
  const ink = identity.colorId ? MEMBER_INKS[identity.colorId] : null;
  const style: InkStyle = ink
    ? { "--member-ink-light": ink.light, "--member-ink-dark": ink.dark }
    : {};
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-baseline gap-1 align-baseline",
        className,
      )}
    >
      <span
        className={cn("inline-flex min-w-0 items-center gap-1", styles.ink)}
        style={style}
      >
        <AppIcon icon={Hexagon} size={14} className="shrink-0" decorative />
        <span className="min-w-0 wrap-anywhere">{identity.name}</span>
      </span>
      {showSelf && identity.isSelf ? (
        <>
          {" "}
          <span className="shrink-0 text-foreground-secondary">
            {providerMemberCopy.self}
          </span>
        </>
      ) : null}
    </span>
  );
}
