import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The backend showcase is also served at api-itams.vercel.app through a
  // rewrite proxy. Server Actions compare the request Origin with the Host, so
  // the proxy host must be explicitly trusted.
  experimental: {
    serverActions: {
      allowedOrigins: ["api-itams.vercel.app", "api-alpha-itams.vercel.app"],
    },
  },
};

export default nextConfig;
