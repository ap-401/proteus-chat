# CDK backend

The CDK application creates a **serverless** backend:

- An on-demand DynamoDB table with point-in-time recovery and no database
  password.
- A private, SSL-enforced S3 bucket for artifacts.
- A Cognito user pool with self-sign-up disabled.
- Cognito groups: `Administrator`, `PowerUser`, and `User`.
- A Cognito user-pool domain and confidential web app client.
- An optional IAM role trusted by Vercel OIDC, scoped to the table, bucket,
  and Cognito user pool. No long-lived AWS access keys are required.

The legacy RDS/VPC implementation has been removed from this stack. The
simulated local PostgreSQL path remains available for development.

## Set up AWS CDK

This project uses AWS CDK v2. A global CDK CLI installation is not required;
the npm scripts use the CDK version installed in `backend/cdk`.

1. Install [Node.js](https://nodejs.org/) matching the root project's supported
   version and the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).
2. Authenticate the AWS CLI with an identity allowed to bootstrap and deploy
   CloudFormation, DynamoDB, S3, Cognito, ECR, and IAM resources. Verify the
   selected account with `aws sts get-caller-identity`.
3. Install the CDK application dependencies:

   ```bash
   npm run backend:cdk:install
   ```

4. Bootstrap each AWS account and region where the backend will be deployed.
   The deploy script runs this step automatically, but it can also be run
   manually when setting up or troubleshooting an environment:

   ```bash
   cd backend/cdk
   npx cdk bootstrap aws://123456789012/us-east-1 --profile my-profile
   ```

   Replace the account ID, region, and profile with the values used for
   deployment. Bootstrapping creates shared resources in the `CDKToolkit`
   CloudFormation stack, including an S3 asset bucket and an ECR repository for
   CDK container assets.

For more information, see the AWS documentation for
[getting started with the CDK](https://docs.aws.amazon.com/cdk/v2/guide/getting-started.html),
[configuring the AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-configure.html),
and [CDK bootstrapping](https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping.html).

## Install and deploy

Prerequisites:

- AWS CLI authenticated with permission to bootstrap and deploy CloudFormation,
  DynamoDB/S3/Cognito/IAM resources.
- Node.js matching the root project's supported version.
- CDK dependencies installed with `npm run backend:cdk:install`.
- A Vercel team/project if you want the runtime role.

```bash
npm run backend:cdk:install
npm run backend:cdk:synth
npm run backend:cdk:deploy -- \
  --profile my-profile \
  --region us-east-1 \
  --vercel-team my-vercel-team \
  --vercel-project proteus-chat
```

Optional parameters:

```bash
npm run backend:cdk:deploy -- \
  --app-url https://workspace.example.com \
  --domain-prefix my-globally-unique-proteus-domain \
  --vercel-team my-vercel-team \
  --vercel-project proteus-chat \
  --retain-data
```

- `--app-url` determines the Cognito callback URL (`<app-url>/callback`).
- `--domain-prefix` must be globally unique in the AWS region.
- `--vercel-team` is the slug from your Vercel team URL. It enables the OIDC
  provider and runtime role. `--vercel-project` defaults to `proteus-chat`.
- `--retain-data` changes table, bucket, and user-pool removal policies to
  `RETAIN` and enables DynamoDB deletion protection. Without it, destroy
  deletes the development resources.

The deploy script bootstraps the account/region, deploys the stack, writes
`backend/cdk/ProteusChatBackend.outputs.json`, reads the Cognito client secret
with the AWS CLI, and generates the root `.env`. Existing `.env` files are
backed up first; generated files are mode `0600`. The Cognito client secret is
not a CloudFormation output.

For Vercel, add these environment variables from the generated `.env`:

- `AUTH_JWT_SECRET`, `AUTH_COOKIE_NAME`
- `IDP_*` and `COGNITO_USER_POOL_ID`
- `DYNAMODB_TABLE` and `DATA_STORE=dynamodb`
- `AWS_REGION`, `S3_BUCKET`, `DATA_RESIDENCY_REGION`, `AWS_ROLE_ARN`
- `AI_GATEWAY_*`

`AWS_ROLE_ARN` lets the deployed Vercel Functions assume the runtime role via
OIDC. Do not set `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY`.

To regenerate `.env` after a stack update or credential rotation:

```bash
npm run backend:cdk:generate-env -- --profile my-profile --region us-east-1
```

## Provision the first user

Self-sign-up is disabled, and groups control roles. Create a Cognito user,
set a password, and add the user to `Administrator`:

```bash
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId-from-outputs> \
  --username admin@example.com \
  --user-attributes Name=email,Value=admin@example.com Name=email_verified,Value=true

aws cognito-idp admin-set-user-password \
  --user-pool-id <UserPoolId-from-outputs> \
  --username admin@example.com \
  --password '<a-strong-password>' \
  --permanent

aws cognito-idp admin-add-user-to-group \
  --user-pool-id <UserPoolId-from-outputs> \
  --username admin@example.com \
  --group-name Administrator

aws cognito-idp list-users \
  --user-pool-id <UserPoolId-from-outputs> \
  --filter 'email = "admin@example.com"' \
  --query 'Users[0].Attributes[?Name==`sub`].Value' \
  --output text
```

Then create the application identity record and seed the model catalog:

```bash
set -a; source .env; set +a
npm run db:bootstrap:dynamodb -- \
  --cognito-sub <cognito-sub> \
  --email admin@example.com \
  --name "Workspace Admin"
```

The bootstrap script is idempotent. After the first admin record exists, use
**Administration → Users → Invite user** for subsequent users. The local
`users` row used by the simulated PostgreSQL backend is documented in
[../README.md](../README.md).

## Clean up

Destroy the AWS stack (requires explicit confirmation):

```bash
npm run backend:cdk:destroy -- --yes --profile my-profile --region us-east-1
```

This leaves the root `.env` and its backups alone. Remove only a generated
`.env` (also backed up first):

```bash
npm run backend:cdk:clean:env -- --yes
```

If `.env` was not generated by the CDK tooling, preserve it or intentionally
remove it with:

```bash
npm run backend:cdk:clean:env -- --yes --force
```

Destroy the stack and remove the generated `.env` in one operation:

```bash
npm run backend:cdk:clean:all -- --yes --profile my-profile --region us-east-1
```

With `--retain-data`, CloudFormation retains the table, bucket, and user pool.
Deploy writes a non-secret `backend/cdk/ProteusChatBackend.deployment.json`
file; destroy replays its context so the retained deletion policies are
preserved. Keep that file until cleanup is complete. Review retained
resources, back up required data, disable deletion protection, and remove them
explicitly. CDK destroy does not remove historical CloudFormation stack records
or the shared per-account/region CDK bootstrap resources.

The S3 bucket may need to be emptied first when retained or externally
protected. By default this stack uses `autoDeleteObjects` for disposable
development buckets.
