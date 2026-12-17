import { readFileSync } from "node:fs";
import path from "node:path";
import type { PoolConfig } from "pg";
import { config } from "@/lib/config";

export type DatabaseSslMode = "disable" | "require" | "verify-full";

/**
 * Resolve node-postgres SSL settings.
 *
 * - `disable`: plaintext (local development only).
 * - `require`: encrypted, but does not verify the server certificate.
 * - `verify-full`: encrypted and verifies the RDS certificate chain and host
 *   name against the bundled Amazon RDS CA (recommended for RDS).
 */
export function resolveDatabaseSsl(
  mode: DatabaseSslMode,
  caPath: string,
): PoolConfig["ssl"] | undefined {
  if (mode === "disable") return undefined;
  if (mode === "require") return { rejectUnauthorized: false };

  // DATABASE_SSL_CA is a runtime path (possibly region-specific), so keep it
  // as a runtime expression instead of letting Turbopack trace the whole app.
  const absolutePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), caPath);
  let ca: string;
  try {
    ca = readFileSync(absolutePath, "utf8");
  } catch {
    throw new Error(
      `DATABASE_SSL=verify-full requires the RDS CA bundle at ${absolutePath}. ` +
        "Download it from https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem",
    );
  }
  return { ca, rejectUnauthorized: true };
}

export function databaseSslConfig(): PoolConfig["ssl"] | undefined {
  return resolveDatabaseSsl(config.DATABASE_SSL, config.DATABASE_SSL_CA);
}