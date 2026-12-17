import { config } from "@/lib/config";
import type { DataStore } from "./store";
import { DynamoDbStore } from "./dynamo-store";
import { getPostgresStore } from "./postgres-store";

export type { DataStore } from "./store";
export { InMemoryStore } from "./memory-store";
export { PostgresStore } from "./postgres-store";
export { DynamoDbStore } from "./dynamo-store";

let dynamoSingleton: DynamoDbStore | null = null;

/**
 * Resolve the configured system-of-record store.
 *
 * Tests inject InMemoryStore directly. Production defaults to DynamoDB when a
 * table is configured; the PostgreSQL implementation remains available for
 * the existing development backend and migration period.
 */
export function getStore(): DataStore {
  if (config.DATA_STORE === "postgres") return getPostgresStore();
  if (config.DATA_STORE === "dynamodb") {
    if (!dynamoSingleton) dynamoSingleton = new DynamoDbStore();
    return dynamoSingleton;
  }
  if (config.DYNAMODB_TABLE) {
    if (!dynamoSingleton) dynamoSingleton = new DynamoDbStore();
    return dynamoSingleton;
  }
  return getPostgresStore();
}