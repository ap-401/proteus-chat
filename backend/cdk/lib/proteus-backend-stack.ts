import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { normalizeAppUrl, parseBoolean } from "./config";

/**
 * Serverless Proteus Chat backend.
 *
 * - DynamoDB on-demand table for application data (no database password).
 * - S3 for brand artifacts.
 * - Cognito groups as the source of truth for application roles.
 * - Optional IAM role trusted by Vercel OIDC; no static AWS access keys.
 */
export class ProteusBackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const appUrl = normalizeAppUrl(this.node.tryGetContext("appUrl") ?? "http://localhost:3000");
    const retainData = parseBoolean(this.node.tryGetContext("retainData"));
    const removalPolicy = retainData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;

    const table = new dynamodb.Table(this, "WorkspaceTable", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: retainData,
      removalPolicy,
    });
    table.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: { name: "gsi1pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "gsi1sk", type: dynamodb.AttributeType.STRING },
    });
    table.addGlobalSecondaryIndex({
      indexName: "GSI2",
      partitionKey: { name: "gsi2pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "gsi2sk", type: dynamodb.AttributeType.STRING },
    });

    const bucket = new s3.Bucket(this, "Artifacts", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      removalPolicy,
      autoDeleteObjects: !retainData,
    });

    const userPool = this.createUserPool(removalPolicy);
    const domainPrefix =
      (this.node.tryGetContext("domainPrefix") as string | undefined) ??
      `proteus-${cdk.Aws.ACCOUNT_ID}-${cdk.Aws.REGION}`;
    const domain = userPool.addDomain("Domain", { cognitoDomain: { domainPrefix } });
    const redirectUri = `${appUrl}/callback`;
    const userPoolClient = userPool.addClient("WebClient", {
      generateSecret: true,
      preventUserExistenceErrors: true,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: [redirectUri],
        logoutUrls: [`${appUrl}/sign-in`],
      },
    });

    this.createGroups(userPool);
    const runtimeRole = this.createVercelRuntimeRole({ table, bucket, userPool });

    this.createOutputs({
      appUrl,
      redirectUri,
      table,
      bucket,
      userPool,
      userPoolClient,
      domain,
      runtimeRole,
    });
  }

  private createUserPool(removalPolicy: cdk.RemovalPolicy) {
    return new cognito.UserPool(this, "UserPool", {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      passwordPolicy: {
        minLength: 12,
        requireDigits: true,
        requireLowercase: true,
        requireUppercase: true,
        requireSymbols: true,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy,
    });
  }
  private createGroups(userPool: cognito.UserPool): void {
    const groups: Array<{ id: string; name: string; precedence: number; description: string }> = [
      {
        id: "Administrator",
        name: "Administrator",
        precedence: 0,
        description: "Full administration",
      },
      {
        id: "PowerUser",
        name: "PowerUser",
        precedence: 1,
        description: "Premium models and higher limits",
      },
      {
        id: "User",
        name: "User",
        precedence: 2,
        description: "Standard workspace access",
      },
    ];
    for (const group of groups) {
      new cognito.CfnUserPoolGroup(this, `Group${group.id}`, {
        userPoolId: userPool.userPoolId,
        groupName: group.name,
        precedence: group.precedence,
        description: group.description,
      });
    }
  }

  private createVercelRuntimeRole(input: {
    table: dynamodb.Table;
    bucket: s3.Bucket;
    userPool: cognito.UserPool;
  }): iam.Role | null {
    const teamSlug = this.node.tryGetContext("vercelTeamSlug") as string | undefined;
    if (!teamSlug) return null;
    const projectName =
      (this.node.tryGetContext("vercelProjectName") as string | undefined) ?? "proteus-chat";
    const issuer = `oidc.vercel.com/${teamSlug}`;
    const audience = `https://vercel.com/${teamSlug}`;

    const provider = new iam.OpenIdConnectProvider(this, "VercelOidc", {
      url: `https://${issuer}`,
      clientIds: [audience],
    });

    const role = new iam.Role(this, "VercelRuntimeRole", {
      description: "Assumed by the Vercel production deployment through OIDC",
      assumedBy: new iam.OpenIdConnectPrincipal(provider, {
        StringEquals: {
          [`${issuer}:aud`]: audience,
          [`${issuer}:sub`]: `owner:${teamSlug}:project:${projectName}:environment:production`,
        },
      }),
    });

    input.table.grantReadWriteData(role);
    input.bucket.grantReadWrite(role);

    const userPoolArn = `arn:${cdk.Aws.PARTITION}:cognito-idp:${this.region}:${this.account}:userpool/${input.userPool.userPoolId}`;
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminGetUser",
          "cognito-idp:AdminEnableUser",
          "cognito-idp:AdminDisableUser",
          "cognito-idp:AdminAddUserToGroup",
          "cognito-idp:AdminRemoveUserFromGroup",
          "cognito-idp:AdminUserGlobalSignOut",
          "cognito-idp:AdminListGroupsForUser",
          "cognito-idp:ListUsers",
        ],
        resources: [userPoolArn],
      }),
    );
    return role;
  }

  private createOutputs(input: {
    appUrl: string;
    redirectUri: string;
    table: dynamodb.Table;
    bucket: s3.Bucket;
    userPool: cognito.UserPool;
    userPoolClient: cognito.UserPoolClient;
    domain: cognito.UserPoolDomain;
    runtimeRole: iam.Role | null;
  }) {
    const issuer = `https://cognito-idp.${this.region}.amazonaws.com/${input.userPool.userPoolId}`;
    const outputs: Record<string, string> = {
      AppUrl: input.appUrl,
      AwsRegion: this.region,
      OrgId: "default-org",
      DynamoTableName: input.table.tableName,
      BucketName: input.bucket.bucketName,
      UserPoolId: input.userPool.userPoolId,
      UserPoolClientId: input.userPoolClient.userPoolClientId,
      IdpIssuer: issuer,
      IdpAuthorizationEndpoint: `${input.domain.baseUrl()}/oauth2/authorize`,
      IdpTokenEndpoint: `${input.domain.baseUrl()}/oauth2/token`,
      IdpJwksUri: `${issuer}/.well-known/jwks.json`,
      IdpRedirectUri: input.redirectUri,
      ...(input.runtimeRole ? { AwsRoleArn: input.runtimeRole.roleArn } : {}),
    };
    for (const [name, value] of Object.entries(outputs)) {
      new cdk.CfnOutput(this, name, { value });
    }
  }
}
