import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";
import { normalizeAppUrl, parseBoolean, validateCidr } from "./config";

/**
 * Development/test backend for Proteus Chat.
 *
 * The database is publicly addressable only so a developer can connect from a
 * workstation, but its security group has no inbound rules unless allowedCidr
 * is supplied. For production, prefer private subnets and the existing-resource
 * configuration path in backend/README.md.
 */
export class ProteusBackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const appUrl = normalizeAppUrl(this.node.tryGetContext("appUrl") ?? "http://localhost:3000");
    const allowedCidr = this.node.tryGetContext("allowedCidr") as string | undefined;
    const retainData = parseBoolean(this.node.tryGetContext("retainData"));
    const removalPolicy = retainData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;

    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [{ name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 }],
    });

    const databaseSecurityGroup = new ec2.SecurityGroup(this, "DatabaseSecurityGroup", {
      vpc,
      description: "Proteus Chat development database access",
      allowAllOutbound: false,
    });
    if (allowedCidr) {
      validateCidr(allowedCidr);
      databaseSecurityGroup.addIngressRule(
        ec2.Peer.ipv4(allowedCidr),
        ec2.Port.tcp(5432),
        "Allow PostgreSQL from the configured developer CIDR only",
      );
    }

    const database = this.createDatabase(vpc, databaseSecurityGroup, retainData, removalPolicy);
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

    this.createOutputs({
      appUrl,
      redirectUri,
      database,
      bucket,
      userPool,
      userPoolClient,
      domain,
      databaseSecurityGroup,
    });
  }

  private createDatabase(
    vpc: ec2.Vpc,
    securityGroup: ec2.SecurityGroup,
    retainData: boolean,
    removalPolicy: cdk.RemovalPolicy,
  ) {
    return new rds.DatabaseInstance(this, "Database", {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16_6,
      }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      publiclyAccessible: true,
      securityGroups: [securityGroup],
      credentials: rds.Credentials.fromGeneratedSecret("postgres"),
      databaseName: "proteus",
      port: 5432,
      allocatedStorage: 20,
      maxAllocatedStorage: 100,
      storageEncrypted: true,
      backupRetention: cdk.Duration.days(retainData ? 7 : 1),
      deletionProtection: retainData,
      multiAz: false,
      removalPolicy,
      deleteAutomatedBackups: !retainData,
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

  private createOutputs(input: {
    appUrl: string;
    redirectUri: string;
    database: rds.DatabaseInstance;
    bucket: s3.Bucket;
    userPool: cognito.UserPool;
    userPoolClient: cognito.UserPoolClient;
    domain: cognito.UserPoolDomain;
    databaseSecurityGroup: ec2.SecurityGroup;
  }) {
    const issuer = `https://cognito-idp.${this.region}.amazonaws.com/${input.userPool.userPoolId}`;
    const outputs: Record<string, string> = {
      AppUrl: input.appUrl,
      AwsRegion: this.region,
      OrgId: "default-org",
      DatabaseHost: input.database.dbInstanceEndpointAddress,
      DatabasePort: input.database.dbInstanceEndpointPort,
      DatabaseName: "proteus",
      DatabaseSecretArn: input.database.secret!.secretArn,
      BucketName: input.bucket.bucketName,
      UserPoolId: input.userPool.userPoolId,
      UserPoolClientId: input.userPoolClient.userPoolClientId,
      IdpIssuer: issuer,
      IdpAuthorizationEndpoint: `${input.domain.baseUrl()}/oauth2/authorize`,
      IdpTokenEndpoint: `${input.domain.baseUrl()}/oauth2/token`,
      IdpJwksUri: `${issuer}/.well-known/jwks.json`,
      IdpRedirectUri: input.redirectUri,
      DatabaseSecurityGroupId: input.databaseSecurityGroup.securityGroupId,
    };
    for (const [name, value] of Object.entries(outputs)) {
      new cdk.CfnOutput(this, name, { value });
    }
  }
}
