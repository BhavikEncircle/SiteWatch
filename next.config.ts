import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["http://192.168.11.112:3002", "http://localhost:3002"],
  serverExternalPackages: ["lighthouse", "chrome-launcher"],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
