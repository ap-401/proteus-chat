#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import path from "node:path";
import { cdkDir, parseArgs, run, stackName } from "./lib/common.mjs";

const args = parseArgs();
const name = stackName(args);
const region = args.region ? String(args.region) : (process.env.AWS_REGION ?? "us-east-1");
let allowedCidr = args["allowed-cidr"] ? String(args["allowed-cidr"]) : undefined;
if (!allowedCidr && args["detect-ip"]) {
  const response = await fetch("https://checkip.amazonaws.com");
  if (!response.ok) throw new Error(`Could not detect public IP: HTTP ${response.status}`);
  allowedCidr = `${(await response.text()).trim()}/32`;
}
if (!allowedCidr) {
  throw new Error(
    "Database ingress requires your public IP. Re-run with --detect-ip or " +
      "--allowed-cidr 203.0.113.10/32. Use a VPN/bastion and a private stack for production.",
  );
}

const outputsFile = args["outputs-file"]
  ? path.resolve(String(args["outputs-file"]))
  : path.join(cdkDir, `${name}.outputs.json`);
const deploymentFile = path.join(cdkDir, `${name}.deployment.json`);
const context = [
  "--context",
  `appUrl=${String(args["app-url"] ?? "http://localhost:3000")}`,
  "--context",
  `allowedCidr=${allowedCidr}`,
  "--context",
  `retainData=${args["retain-data"] ? "true" : "false"}`,
];
if (args["domain-prefix"]) {
  context.push("--context", `domainPrefix=${args["domain-prefix"]}`);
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
      allowedCidr,
      domainPrefix: args["domain-prefix"] ? String(args["domain-prefix"]) : null,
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
