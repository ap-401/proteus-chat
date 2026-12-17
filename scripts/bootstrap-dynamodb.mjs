#!/usr/bin/env node
/**
 * Bootstrap a DynamoDB-backed workspace with the model catalog and the first
 * administrator. Idempotent: re-running updates the same keys.
 *
 * Required env:
 *   AWS_REGION, DYNAMODB_TABLE, IDP_ORG_ID (default: default-org)
 *
 * Usage:
 *   node scripts/bootstrap-dynamodb.mjs \
 *     --cognito-sub <cognito-sub> \
 *     --email admin@example.com \
 *     --name "Workspace Admin"
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

const args = process.argv.slice(2);
function arg(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const region = process.env.AWS_REGION ?? "us-east-1";
const table = process.env.DYNAMODB_TABLE;
const orgId = process.env.IDP_ORG_ID ?? "default-org";
const subject = arg("cognito-sub");
const email = arg("email");
const displayName = arg("name") ?? "Workspace Admin";

if (!table) throw new Error("DYNAMODB_TABLE is required");
if (!subject || !email) {
  throw new Error("Usage: --cognito-sub <sub'> --email <email> [--name <display name>]");
}

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
  marshallOptions: { removeUndefinedValues: true },
});

const models = [
  {
    id: "amazon/nova-pro",
    display_name: "Amazon Nova Pro",
    provider: "bedrock",
    available: true,
    min_role: "user",
  },
  {
    id: "amazon/nova-lite",
    display_name: "Amazon Nova Lite",
    provider: "bedrock",
    available: true,
    min_role: "user",
  },
  {
    id: "anthropic/claude-sonnet-4.5",
    display_name: "Claude Sonnet 4.5",
    provider: "bedrock",
    available: true,
    min_role: "power_user",
  },
  {
    id: "amazon/titan-text-express",
    display_name: "Amazon Titan Text Express",
    provider: "bedrock",
    available: false,
    min_role: "user",
  },
];

for (const model of models) {
  await client.send(
    new PutCommand({
      TableName: table,
      Item: { pk: "MODELS", sk: `MODEL#${model.id}`, entity: "MODEL", ...model },
    }),
  );
}

const userId = arg("user-id") ?? crypto.randomUUID();
const now = new Date().toISOString();
const user = {
  id: userId,
  org_id: orgId,
  idp_subject: subject,
  email,
  display_name: displayName,
  role: "admin",
  access_status: "active",
  created_at: now,
  updated_at: now,
};

await client.send(
  new PutCommand({
    TableName: table,
    Item: {
      pk: `ORG#${orgId}#USER#${userId}`,
      sk: "PROFILE",
      entity: "USER",
      ...user,
      gsi2pk: `ORG#${orgId}`,
      gsi2sk: `USER#${now}#${userId}`,
    },
  }),
);
await client.send(
  new PutCommand({
    TableName: table,
    Item: {
      pk: `ORG#${orgId}`,
      sk: `IDP#${subject}`,
      entity: "IDP_ALIAS",
      org_id: orgId,
      user_id: userId,
      idp_subject: subject,
    },
  }),
);

console.log(`Seeded ${models.length} models and admin ${email} (${userId}) in ${table}.`);
console.log("Ensure the Cognito user is a member of the Administrator group.");