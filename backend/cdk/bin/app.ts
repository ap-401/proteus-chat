#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { ProteusBackendStack } from "../lib/proteus-backend-stack";

const app = new cdk.App();
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
};

new ProteusBackendStack(app, app.node.tryGetContext("stackName") ?? "ProteusChatBackend", {
  env,
  description: "Proteus Chat development backend: RDS PostgreSQL, S3, and Cognito",
});
