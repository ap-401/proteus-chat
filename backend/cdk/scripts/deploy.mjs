#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import path from "node:path";
import { cdkDir, parseArgs, run, stackName } from "./lib/common.mjs";

const args = parseArgs();
const name = stackName(args);
const region = args.region ? String(args.region) : (process.env.AWS_REGION ?? "us-east-1");
const outputsFile = args["outputs-file"]
  ? path.resolve(String(args["outputs-file"]))
  : path.join(cdkDir, `${name}.outputs.json`);
const deploymentFile = path.join(cdkDir, `${name}.deployment.json`);
const context = [
  "--context",
  `appUrl=${String(args["app-url"] ?? "http://localhost:3000")}`,
  "--context",
  `retainData=${args["retain-data"] ? "true" : "false"}`,
];
if (args["domain-prefix"]) {
  context.push("--context", `domainPrefix=${args["domain-prefix"]}`);
}
if (args["vercel-team"]) {
  context.push("--context", `vercelTeamSlug=${String(args["vercel-team"])}`);
}
if (args["vercel-project"]) {
  context.push("--context", `vercelProjectName=${String(args["vercel-project"])}`);
}

run("npx", ["cdk", "bootstrap", ...(args.profile ? ["--profile", String(args.profile)] : [])], {
  cwd: cdkDir,
  env: { CDK_DEFAULT_REGION: region },
});
run(
  "npx",
  [
    "cdk",
    "deploy",
    "--require-approval",
    "never",
    "--outputs-file",
    outputsFile,
    "--context",
    `stackName=${name}`,
    ...context,
    ...(args.profile ? ["--profile", String(args.profile)] : []),
    ...(args.region ? ["--region", String(args.region)] : []),
  ],
  {
    cwd: cdkDir,
    env: { CDK_DEFAULT_REGION: region },
  },
);
// `cdk destroy` re-synthesizes the template. Preserve deploy-time context so
// retainData=true cannot accidentally become a deletion policy of DELETE.
writeFileSync(
  deploymentFile,
  `${JSON.stringify(
    {
      stackName: name,
      region,
      profile: args.profile ? String(args.profile) : null,
      appUrl: String(args["app-url"] ?? "http://localhost:3000"),
      domainPrefix: args["domain-prefix"] ? String(args["domain-prefix"]) : null,
      vercelTeamSlug: args["vercel-team"] ? String(args["vercel-team"]) : null,
      vercelProjectName: args["vercel-project"] ? String(args["vercel-project"]) : null,
      retainData: Boolean(args["retain-data"]),
      deployedAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
  { mode: 0o600 },
);
console.log(`Saved deployment context to ${deploymentFile} (no secrets).`);

run("node", ["scripts/generate-env.mjs", ...process.argv.slice(2)], {
  cwd: cdkDir,
  env: { AWS_REGION: region },
});