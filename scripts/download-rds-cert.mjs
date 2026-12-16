#!/usr/bin/env node
/**
 * Download the public Amazon RDS CA bundle used for verify-full TLS.
 *
 * The bundle is intentionally not committed so it can be refreshed as AWS
 * rotates certificates. Run with `npm run certs:download`.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const url =
  process.env.RDS_CA_BUNDLE_URL ??
  "https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destination = path.join(root, "certs", "global-bundle.pem");

const response = await fetch(url);
if (!response.ok) {
  throw new Error(`Failed to download RDS CA bundle: HTTP ${response.status}`);
}
const body = Buffer.from(await response.arrayBuffer());
if (!body.toString("utf8").includes("BEGIN CERTIFICATE")) {
  throw new Error("Downloaded file does not look like a PEM certificate bundle");
}
await mkdir(path.dirname(destination), { recursive: true });
await writeFile(destination, body);
console.log(`Wrote ${body.length} bytes to ${path.relative(root, destination)}`);