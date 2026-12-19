import type { NextConfig } from "next";

import { buildAppSecurityHeaders } from "./src/lib/security/response-security-headers";

export { REFERRER_POLICY } from "./src/lib/security/response-security-headers";

const nextConfig: NextConfig = {
  reactCompiler: true,
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
    qualities: [75, 90],
  },
  headers() {
    return [
      {
        source: "/:path*",
        headers: buildAppSecurityHeaders(),
      },
    ];
  },
};

export default nextConfig;
