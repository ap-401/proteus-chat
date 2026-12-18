import path from "node:path";
import type { NextConfig } from "next";

/**
 * Proteus Chat runs on Vercel (serverless / Fluid Compute). The AWS data plane
 * (DynamoDB, S3, Bedrock) is reached over TLS with short-lived Vercel OIDC
 * credentials and IAM; no AWS resource is made public. A production deployment
 * that needs private networking would use Vercel Secure Compute (VPC peering /
 * static egress IPs) or AWS PrivateLink/VPC endpoints.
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