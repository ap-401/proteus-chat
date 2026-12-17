#!/usr/bin/env node
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { cdkDir, parseArgs, run, stackName } from "./lib/common.mjs";

const args = parseArgs();
if (!args.yes) {
  throw new Error(
    "Destroy permanently deletes the stack resources (unless retainData=true was used). " +
      "Re-run with --yes after reviewing the target account, region, and stack.",
  );
}
const name = stackName(args);
const outputsFile = path.join(cdkDir, `${name}.outputs.json`);
const deploymentFile = path.join(cdkDir, `${name}.deployment.json`);
const deployment = existsSync(deploymentFile)
  ? JSON.parse(readFileSync(deploymentFile, "utf8"))
  : {};
const region = args.region
  ? String(args.region)
  : (process.env.AWS_REGION ?? deployment.region ?? "us-east-1");
const profileName = args.profile ?? deployment.profile;
const profile = profileName ? ["--profile", String(profileName)] : [];
const regionArgs = region ? ["--region", String(region)] : [];
const context = [
  "--context",
  `appUrl=${String(deployment.appUrl ?? "http://localhost:3000")}`,
  "--context",
  `retainData=${deployment.retainData ? "true" : "false"}`,
];
if (deployment.domainPrefix) {
  context.push("--context", `domainPrefix=${deployment.domainPrefix}`);
}
if (deployment.vercelTeamSlug) {
  context.push("--context", `vercelTeamSlug=${deployment.vercelTeamSlug}`);
}
if (deployment.vercelProjectName) {
  context.push("--context", `vercelProjectName=${deployment.vercelProjectName}`);
}

run("npx", ["cdk", "destroy", "--force", ...context, ...profile, ...regionArgs], {
  cwd: cdkDir,
  env: { CDK_DEFAULT_REGION: region },
});

if (!args["keep-outputs"]) {
  for (const file of [outputsFile, deploymentFile]) {
    if (existsSync(file)) {
      rmSync(file);
      console.log(`Removed ${file}`);
    }
  }
}
console.log("AWS stack destroy completed. The root .env file was not changed.");
console.log("To remove only the generated .env, run: npm run backend:cdk:clean:env -- --yes");