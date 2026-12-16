import type { DataStore } from "./store";
import { getPostgresStore } from "./postgres-store";

export type { DataStore } from "./store";
export { InMemoryStore } from "./memory-store";
export { PostgresStore } from "./postgres-store";

/**
 * Resolve the system-of-record store. Production always uses RDS Postgres;
 * tests inject an InMemoryStore directly into services.
 */
export function getStore(): DataStore {
  return getPostgresStore();
}