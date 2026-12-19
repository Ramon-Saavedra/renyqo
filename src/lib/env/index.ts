const LOCAL_API_FALLBACK = "http://localhost:3000";
const LOCAL_SITE_FALLBACK = "http://localhost:3000";

export function isSyntheticE2eBuild(): boolean {
  return process.env.NEXT_PUBLIC_SYNTHETIC_E2E_BUILD === "true";
}

function isDeployableProductionArtifact(): boolean {
  return process.env.NODE_ENV === "production" && !isSyntheticE2eBuild();
}

function isLocalhostOrigin(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
    );
  } catch {
    return false;
  }
}

function requirePublicOrigin(
  name: string,
  raw: string | undefined,
  devFallback: string,
): string {
  const trimmed = raw?.trim();
  if (trimmed) {
    if (isDeployableProductionArtifact() && isLocalhostOrigin(trimmed)) {
      throw new Error(
        `${name} must not use a localhost origin in deployable production artifacts`,
      );
    }
    return trimmed;
  }
  if (isDeployableProductionArtifact()) {
    throw new Error(`${name} is required in deployable production artifacts`);
  }
  return devFallback;
}

export const API_URL = requirePublicOrigin(
  "NEXT_PUBLIC_API_URL",
  process.env.NEXT_PUBLIC_API_URL,
  LOCAL_API_FALLBACK,
);

export const SITE_URL = requirePublicOrigin(
  "NEXT_PUBLIC_SITE_URL",
  process.env.NEXT_PUBLIC_SITE_URL,
  LOCAL_SITE_FALLBACK,
);

export function isRealtimeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_REALTIME_ENABLED === "true";
}
