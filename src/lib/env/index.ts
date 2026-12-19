const LOCAL_API_FALLBACK = "http://localhost:3000";
const LOCAL_SITE_FALLBACK = "http://localhost:3000";

export function isSyntheticE2eBuild(): boolean {
  return process.env.NEXT_PUBLIC_SYNTHETIC_E2E_BUILD === "true";
}

function isDeployableProductionArtifact(): boolean {
  return process.env.NODE_ENV === "production" && !isSyntheticE2eBuild();
}

function parseHttpHttpsPublicUrl(value: string, name: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTP or HTTPS URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must use the http or https scheme`);
  }
  if (!url.hostname) {
    throw new Error(`${name} must include a hostname`);
  }
  return url;
}

function normalizeHostname(hostname: string): string {
  let host = hostname.toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  return host.replace(/\.$/, "");
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);
  if (normalized === "localhost" || normalized.endsWith(".localhost")) {
    return true;
  }
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") {
    return true;
  }
  const ipv4Match = /^(\d{1,3})(?:\.(\d{1,3})){3}$/.exec(normalized);
  if (ipv4Match) {
    const octets = normalized
      .split(".")
      .map((part) => Number.parseInt(part, 10));
    if (
      octets.length === 4 &&
      octets.every(
        (octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255,
      )
    ) {
      if (octets[0] === 127) return true;
      if (octets.every((octet) => octet === 0)) return true;
    }
  }
  return false;
}

function requirePublicOrigin(
  name: string,
  raw: string | undefined,
  devFallback: string,
): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    if (isDeployableProductionArtifact()) {
      throw new Error(`${name} is required in deployable production artifacts`);
    }
    return devFallback;
  }

  const url = parseHttpHttpsPublicUrl(trimmed, name);
  if (isDeployableProductionArtifact() && isLoopbackHostname(url.hostname)) {
    throw new Error(
      `${name} must not use a loopback hostname in deployable production artifacts`,
    );
  }
  return trimmed;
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
