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
  // The RDS CA bundle is downloaded at build time and read at runtime, so it
  // must be traced into every serverless function bundle.
  outputFileTracingIncludes: {
    "/**/*": ["./certs/global-bundle.pem"],
  },
};

export default nextConfig;