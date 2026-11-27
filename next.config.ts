import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  serverExternalPackages: ["googleapis", "@google-cloud/storage"],
  output: "standalone",
  // The app opens on Overview; Jobs lives at /jobs.
  redirects: async () => [{ source: "/", destination: "/overview", permanent: false }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [{ key: "Cache-Control", value: "no-store" }],
    },
  ],
};

export default nextConfig;
