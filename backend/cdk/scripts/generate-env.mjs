#!/usr/bin/env node
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  awsArgs,
  cdkDir,
  generatedMarker,
  parseArgs,
  readDotEnv,
  rootEnvPath,
  run,
  stackName,
  stackOutputs,
} from "./lib/common.mjs";

const args = parseArgs();
const name = stackName(args);
const outputsFile = args["outputs-file"]
  ? path.resolve(String(args["outputs-file"]))
  : path.join(cdkDir, `${name}.outputs.json`);
const outputs = stackOutputs(outputsFile, name);

const clientSecret = run(
  "aws",
  [
    "cognito-idp",
    "describe-user-pool-client",
    "--user-pool-id",
    outputs.UserPoolId,
    "--client-id",
    outputs.UserPoolClientId,
    "--query",
    "UserPoolClient.ClientSecret",
    "--output",
    "text",
    ...awsArgs(args),
  ],
  { capture: true },
).stdout.trim();

function envValue(value) {
  const string = String(value ?? "");
  return /^[A-Za-z0-9_./:@%+=,-]*$/.test(string) ? string : JSON.stringify(string);
}

const oldEnv = readDotEnv();
const authSecret = oldEnv.AUTH_JWT_SECRET?.trim() || randomBytes(48).toString("base64url");
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

if (existsSync(rootEnvPath)) {
  copyFileSync(rootEnvPath, `${rootEnvPath}.backup-${timestamp}`);
  console.log(`Backed up the existing .env to .env.backup-${timestamp}`);
}

const lines = [
  `# ${generatedMarker}`,
  `# Stack: ${name}; generated at ${new Date().toISOString()}`,
  "# Re-run `npm run backend:cdk:generate-env` after stack updates.",
  "",
  "# --- Stateless session JWT ---",
  `AUTH_JWT_SECRET=${envValue(authSecret)}`,
  "AUTH_COOKIE_NAME=proteus_session",
  "",
  "# --- Amazon Cognito (groups are the source of truth for roles) ---",
  `IDP_ISSUER=${envValue(outputs.IdpIssuer)}`,
  `IDP_CLIENT_ID=${envValue(outputs.UserPoolClientId)}`,
  `IDP_CLIENT_SECRET=${envValue(clientSecret)}`,
  `IDP_REDIRECT_URI=${envValue(outputs.IdpRedirectUri)}`,
  `IDP_AUTHORIZATION_ENDPOINT=${envValue(outputs.IdpAuthorizationEndpoint)}`,
  `IDP_TOKEN_ENDPOINT=${envValue(outputs.IdpTokenEndpoint)}`,
  `IDP_JWKS_URI=${envValue(outputs.IdpJwksUri)}`,
  `IDP_ORG_ID=${envValue(outputs.OrgId)}`,
  `COGNITO_USER_POOL_ID=${envValue(outputs.UserPoolId)}`,
  "",
  "# --- DynamoDB (serverless data plane; no database password) ---",
  `DYNAMODB_TABLE=${envValue(outputs.DynamoTableName)}`,
  "DATA_STORE=dynamodb",
  "",
  "# --- Vercel AI Gateway (fill in before chatting) ---",
  `AI_GATEWAY_API_KEY=${envValue(oldEnv.AI_GATEWAY_API_KEY ?? "")}`,
  "AI_GATEWAY_BASE_URL=https://ai-gateway.vercel.sh/v4/ai",
  `AI_DEFAULT_MODEL=${envValue(oldEnv.AI_DEFAULT_MODEL ?? "amazon/nova-pro")}`,
  `AI_FALLBACK_MODELS=${envValue(
    oldEnv.AI_FALLBACK_MODELS ?? "amazon/nova-lite,anthropic/claude-sonnet-4.5",
  )}`,
  "",
  "# --- AWS data plane ---",
  `AWS_REGION=${envValue(outputs.AwsRegion ?? oldEnv.AWS_REGION ?? "us-east-1")}`,
  `S3_BUCKET=${envValue(outputs.BucketName)}`,
  `DATA_RESIDENCY_REGION=${envValue(
    outputs.AwsRegion ?? oldEnv.DATA_RESIDENCY_REGION ?? "us-east-1",
  )}`,
  ...(outputs.AwsRoleArn
    ? [
        "",
        "# --- Vercel OIDC workload identity (no long-lived AWS keys) ---",
        `AWS_ROLE_ARN=${envValue(outputs.AwsRoleArn)}`,
      ]
    : []),
  "",
];
writeFileSync(rootEnvPath, lines.join("\n"), { mode: 0o600 });
console.log(`Wrote ${rootEnvPath} for stack ${name}.`);
console.log("Next: npm run dev");
