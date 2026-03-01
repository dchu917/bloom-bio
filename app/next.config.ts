import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Disable gzip compression — it buffers entire SSE responses,
  // preventing real-time streaming to the client.
  compress: false,
  serverExternalPackages: ["@daytonaio/sdk"],
};

export default nextConfig;
