import { API_URL } from "../env/index";

export const REFERRER_POLICY = "strict-origin-when-cross-origin";

export const PERMISSIONS_POLICY =
  "camera=(), microphone=(self), geolocation=(), payment=()";

function websocketOrigin(apiUrl: string): string {
  try {
    const url = new URL(apiUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.origin;
  } catch {
    return "";
  }
}

export function buildContentSecurityPolicy(apiUrl: string): string {
  const isDevelopment = process.env.NODE_ENV === "development";
  const connectSources = ["'self'", apiUrl, websocketOrigin(apiUrl)]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `connect-src ${connectSources}`,
    "img-src 'self' data: blob: https://res.cloudinary.com",
    "font-src 'self'",
  ].join("; ");
}

export function buildAppSecurityHeaders(): Array<{
  key: string;
  value: string;
}> {
  const deployableHttps =
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_SYNTHETIC_E2E_BUILD !== "true" &&
    API_URL.startsWith("https://");

  const headers: Array<{ key: string; value: string }> = [
    { key: "Referrer-Policy", value: REFERRER_POLICY },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value: PERMISSIONS_POLICY,
    },
    {
      key: "Content-Security-Policy",
      value: buildContentSecurityPolicy(API_URL),
    },
  ];

  if (deployableHttps) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=31536000; includeSubDomains",
    });
  }

  return headers;
}
