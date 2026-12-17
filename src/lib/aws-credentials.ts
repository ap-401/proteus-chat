import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import { config } from "@/lib/config";

/**
 * Resolve AWS SDK credentials without long-lived access keys.
 *
 * In Vercel, AWS_ROLE_ARN points to an IAM role that trusts Vercel's OIDC
 * issuer. Outside Vercel, returning undefined lets the AWS SDK use its normal
 * chain (environment variables, shared config/SSO, container metadata, etc.).
 */
export function awsSdkCredentials() {
  if (!config.AWS_ROLE_ARN) return undefined;
  return awsCredentialsProvider({ roleArn: config.AWS_ROLE_ARN });
}

export function requireCognitoUserPoolId(): string {
  if (!config.COGNITO_USER_POOL_ID) {
    throw new Error("COGNITO_USER_POOL_ID is not configured");
  }
  return config.COGNITO_USER_POOL_ID;
}

export function requireDynamoTable(): string {
  if (!config.DYNAMODB_TABLE) {
    throw new Error("DYNAMODB_TABLE is not configured");
  }
  return config.DYNAMODB_TABLE;
}