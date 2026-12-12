import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "pdfkit", "exceljs"],
  // Contact sheets are uploaded through a form action.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  // Photos are pre-sized on disk. The optimiser fetches them through src/proxy.ts with no
  // Host header, which the access check (rightly) refuses, so images are served as files.
  images: { unoptimized: true },
};

export default nextConfig;
