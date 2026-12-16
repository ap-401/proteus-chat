import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { resolveDatabaseSsl } from "@/server/db/ssl";

const tempDir = mkdtempSync(path.join(tmpdir(), "db-ssl-test-"));
const caPath = path.join(tempDir, "bundle.pem");
writeFileSync(caPath, "-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----\n");

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("database SSL configuration", () => {
  it("disables TLS when mode is disable", () => {
    expect(resolveDatabaseSsl("disable", caPath)).toBeUndefined();
  });

  it("encrypts without certificate verification in require mode", () => {
    expect(resolveDatabaseSsl("require", caPath)).toEqual({
      rejectUnauthorized: false,
    });
  });

  it("verifies the RDS certificate chain and hostname in verify-full mode", () => {
    const ssl = resolveDatabaseSsl("verify-full", caPath) as {
      ca: string;
      rejectUnauthorized: boolean;
    };
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(ssl.ca).toContain("BEGIN CERTIFICATE");
  });

  it("fails clearly when the CA bundle is missing", () => {
    expect(() =>
      resolveDatabaseSsl("verify-full", path.join(tempDir, "does-not-exist.pem")),
    ).toThrow(/RDS CA bundle/);
  });
});