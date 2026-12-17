# Backend deployment options

The application supports three backend modes. All use the same code and the
root `.env` file.

| Mode                     | Database                               | Identity                      | Best for                         |
| ------------------------ | -------------------------------------- | ----------------------------- | -------------------------------- |
| [Simulated](./simulated) | Local Docker PostgreSQL + sample rows  | Your OIDC provider            | Offline database/UI development  |
| [CDK](./cdk)             | New Amazon RDS PostgreSQL              | New Cognito user pool         | Disposable AWS development/test  |
| Existing resources       | Customer-managed RDS/PostgreSQL and S3 | Customer-managed OIDC/Cognito | Production/customer environments |

> Simulated mode does **not** emulate Cognito. It provides a real PostgreSQL
> database and sample application rows. Configure an OIDC provider for browser
> sign-in, or use the CDK option to create one.

## 1. Simulated backend

Prerequisite: Docker Desktop or Docker Engine with Compose v2.

```bash
npm run backend:simulated
npm run backend:simulated:env -- --yes
npm run dev
```

`backend:simulated:env` creates the root `.env` from
`backend/simulated/.env.example`. It refuses to run without `--yes` and backs
up any existing `.env` to a timestamped `.env.backup-*` first.

Default database:

```text
postgresql://postgres:postgres@127.0.0.1:5432/proteus
```

For another local port, run `PROTEUS_POSTGRES_PORT=55432 npm run
backend:simulated` and update `DATABASE_URL` in `.env` to port 55432.

On first startup, Postgres runs the real
`src/server/db/migrations/001_init.sql`, then adds sample data:

| Email                 | IdP subject         | Role          |
| --------------------- | ------------------- | ------------- |
| `admin@example.com`   | `simulated-admin`   | admin, active |
| `member@example.com`  | `simulated-member`  | user, active  |
| `revoked@example.com` | `simulated-revoked` | user, revoked |

Configure the `IDP_*` values in `.env`. The IdP's `sub` claim must match
`idp_subject`; otherwise sign-in is denied. To map the sample admin:

```bash
npm --prefix backend/simulated run psql
```

```sql
UPDATE users SET idp_subject = '<your-idp-sub>'
WHERE org_id = 'default-org' AND email = 'admin@example.com';
```

### Stop, reset, and clean up

```bash
# Stop containers; keep the database volume and data.
npm run backend:simulated:stop

# Restart after stopping.
npm run backend:simulated

# Recreate schema and sample data from scratch (deletes local data).
npm run backend:simulated:reset

# Remove containers, network, and the named database volume.
npm run backend:simulated:clean

# Optional: remove the generated .env (backed up first).
npm run backend:cdk:clean:env -- --yes
```

`clean` does not delete Docker images or repository files. Init scripts only
run against a new database volume; use `reset` after changing schema or seeds.
The migration is idempotent. For an empty volume you can also start the app
without sample data by removing `backend/simulated/init/002_sample_data.sql`
before the first startup, then running `npm run db:migrate`.

## 2. CDK backend

See [cdk/README.md](./cdk/README.md) for full deployment, `.env` generation,
user-provisioning, and cleanup instructions.

```bash
npm run backend:cdk:install
npm run backend:cdk:deploy -- --profile my-profile --region us-east-1
npm run certs:download
npm run db:migrate
npm run dev
```

Deployment writes the root `.env` from CDK outputs and backs up any existing
file first. Clean up with:

```bash
# Destroy AWS resources; keep .env.
npm run backend:cdk:destroy -- --yes --profile my-profile --region us-east-1

# Or destroy AWS resources and remove the generated .env (backed up first).
npm run backend:cdk:clean:all -- --yes --profile my-profile --region us-east-1
```

## 3. Existing AWS or customer-managed resources

No deployment command is required. Copy `.env.example` to `.env` and populate
the existing values:

```bash
cp .env.example .env
```

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME
DATABASE_SSL=verify-full
DATABASE_SSL_CA=certs/global-bundle.pem

AUTH_JWT_SECRET=<at-least-32-random-characters>
AUTH_COOKIE_NAME=proteus_session

IDP_ISSUER=https://cognito-idp.<region>.amazonaws.com/<user-pool-id>
IDP_CLIENT_ID=<existing-client-id>
IDP_CLIENT_SECRET=<existing-client-secret>
IDP_REDIRECT_URI=http://localhost:3000/callback
IDP_ORG_ID=default-org

AI_GATEWAY_API_KEY=<your-key>
AI_GATEWAY_BASE_URL=https://ai-gateway.vercel.sh/v1/ai
AI_DEFAULT_MODEL=amazon/nova-pro
AI_FALLBACK_MODELS=amazon/nova-lite,anthropic/claude-sonnet-4.5

AWS_REGION=<region>
S3_BUCKET=<existing-bucket>
DATA_RESIDENCY_REGION=<region>
```

For a Cognito hosted domain, omit the three explicit endpoint variables and let
the app discover them from `IDP_ISSUER`. If set explicitly, use:

```env
IDP_AUTHORIZATION_ENDPOINT=https://<domain>.auth.<region>.amazoncognito.com/oauth2/authorize
IDP_TOKEN_ENDPOINT=https://<domain>.auth.<region>.amazoncognito.com/oauth2/token
IDP_JWKS_URI=https://cognito-idp.<region>.amazonaws.com/<user-pool-id>/.well-known/jwks.json
```

Then run:

```bash
npm run certs:download
npm run db:migrate
npm run dev
```

The migration runner only adds the application schema. It does not create the
RDS instance, database, Cognito pool, S3 bucket, IAM permissions, network
rules, or application users. Provision those through your normal customer
process. Never commit `.env`; it is already ignored.

### Existing-resource cleanup

This repository does not own customer-managed resources and will not delete
them. Stop the local app with `Ctrl+C`. Back up and delete the root `.env`
yourself when no longer needed. Apply your normal change-control process to
remove cloud resources, IAM permissions, database users, and Cognito users.
