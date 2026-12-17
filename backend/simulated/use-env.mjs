#!/usr/bin/env node
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = new Set(process.argv.slice(2));
if (!args.has("--yes")) {
  throw new Error(
    "This replaces the root .env. Re-run with --yes; any existing .env will be backed up first.",
  );
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = path.join(root, "backend/simulated/.env.example");
const target = path.join(root, ".env");
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
if (existsSync(target)) {
  const backup = path.join(root, `.env.backup-${timestamp}`);
  copyFileSync(target, backup);
  console.log(`Backed up the existing .env to ${path.basename(backup)}`);
}
copyFileSync(source, target);
console.log(`Created ${target} from the simulated backend template.`);
console.log(
  readFileSync(source, "utf8").includes("IDP_ISSUER=")
    ? "Set the IDP_* values in .env before browser sign-in."
    : "",
);
