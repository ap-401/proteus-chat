import path from "node:path";
import type { NextConfig } from "next";

/**
 * Proteus Chat runs on Vercel (serverless / Fluid Compute). The AWS data plane
 * (RDS Postgres, S3, Bedrock) is reached through the Secure Compute boundary;
 * no private AWS resource is exposed publicly.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  outputFileTracingRoot: path.resolve(__dirname),
};

export default nextConfig;