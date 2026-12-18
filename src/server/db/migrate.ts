/* eslint-disable no-console */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { config } from "@/lib/config";
import { databaseSslConfig } from "./ssl";

/**
 * Minimal migration runner. Applies SQL files in lexical order and records
 * them in schema_migrations. Run with `npm run db:migrate`.
 */
async function main(): Promise<void> {
  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to run migrations");
  }
  const pool = new Pool({
    connectionString: config.DATABASE_URL,
    ssl: databaseSslConfig(),
  });
  try {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         filename TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    const dir = path.join(process.cwd(), "src/server/db/migrations");
    const files = ["001_init.sql", "002_usage_and_model_roles.sql", "003_attachments.sql"];
    for (const file of files) {
      const { rows } = await pool.query(
        "SELECT filename FROM schema_migrations WHERE filename = $1",
        [file],
      );
      if (rows.length > 0) {
        console.log(`skip ${file} (already applied)`);
        continue;
      }
      const sql = await readFile(path.join(dir, file), "utf8");
      await pool.query("BEGIN");
      try {
        await pool.query(sql);
        await pool.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
        await pool.query("COMMIT");
        console.log(`applied ${file}`);
      } catch (error) {
        await pool.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("migration failed", error instanceof Error ? error.message : error);
  process.exit(1);
});