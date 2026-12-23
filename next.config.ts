import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The backend showcase is also served at api-alphamead-itams.vercel.app (and
  // legacy api-itams.vercel.app) through a rewrite proxy. Server Actions compare
  // the request Origin with the Host, so the proxy hosts must be explicitly trusted.
  experimental: {
    serverActions: {
      allowedOrigins: [
        "api-alphamead-itams.vercel.app",
        "api-itams.vercel.app",
        "api-alpha-itams.vercel.app",
      ],
    },
  },
};

export default nextConfig;
