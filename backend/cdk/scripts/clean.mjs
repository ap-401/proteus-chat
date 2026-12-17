#!/usr/bin/env node
import path from "node:path";
import { cdkDir, parseArgs, run } from "./lib/common.mjs";

const args = parseArgs();
const forwarded = process.argv.slice(2);
if (args["keep-env"] !== true) {
  run("node", ["scripts/remove-env.mjs", ...forwarded], {
    cwd: cdkDir,
  });
}
if (args.stack) {
  run("node", ["scripts/destroy.mjs", ...forwarded], {
    cwd: cdkDir,
  });
}
console.log(`Local CDK cleanup complete for ${path.basename(process.cwd())}.`);
console.log("Pass --stack --yes to destroy AWS resources too.");
