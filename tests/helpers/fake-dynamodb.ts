import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";

type Item = Record<string, unknown>;

/**
 * Minimal in-memory DynamoDB DocumentClient double. It implements the exact
 * command shapes used by DynamoDbStore so the store's key design, filtering,
 * ordering, and atomic usage counters can be exercised without AWS.
 */
export class FakeDynamoDocumentClient {
  readonly items = new Map<string, Item>();

  private key(pk: string, sk: string): string {
    return `${pk}||${sk}`;
  }

  async send(command: unknown): Promise<unknown> {
    if (command instanceof PutCommand) {
      const input = command.input as unknown as { Item: Item };
      this.items.set(this.key(String(input.Item.pk), String(input.Item.sk)), {
        ...input.Item,
      });
      return {};
    }
    if (command instanceof GetCommand) {
      const input = command.input as unknown as { Key: { pk: string; sk: string } };
      const item = this.items.get(this.key(input.Key.pk, input.Key.sk));
      return { Item: item ? { ...item } : undefined };
    }
    if (command instanceof DeleteCommand) {
      const input = command.input as unknown as { Key: { pk: string; sk: string } };
      this.items.delete(this.key(input.Key.pk, input.Key.sk));
      return {};
    }
    if (command instanceof QueryCommand) {
      return { Items: this.query(command.input) };
    }
    if (command instanceof UpdateCommand) {
      return this.update(command.input);
    }
    throw new Error(`Unsupported command: ${String(command)}`);
  }

  private query(input: Record<string, unknown>): Item[] {
    const indexName = input.IndexName as string | undefined;
    const pkName = indexName === "GSI1" ? "gsi1pk" : indexName === "GSI2" ? "gsi2pk" : "pk";
    const skName = indexName === "GSI1" ? "gsi1sk" : indexName === "GSI2" ? "gsi2sk" : "sk";
    const values = (input.ExpressionAttributeValues ?? {}) as Record<string, unknown>;
    const pkValue = values[":pk"];
    const prefix = values[":skPrefix"];
    const providedNames = input.ExpressionAttributeNames as
      | Record<string, string>
      | undefined;
    // Match the real service's validation: an explicitly supplied empty map is
    // rejected even though the in-memory implementation could ignore it.
    if (providedNames !== undefined && Object.keys(providedNames).length === 0) {
      throw new Error("ValidationException: ExpressionAttributeNames must not be empty");
    }
    const names = providedNames ?? {};
    const resolvedPkName = names["#pk"] ?? pkName;
    const ascending = input.ScanIndexForward !== false;
    const limit = input.Limit as number | undefined;

    let results = [...this.items.values()].filter((item) => item[resolvedPkName] === pkValue);
    if (prefix !== undefined) {
      results = results.filter(
        (item) => typeof item[skName] === "string" && String(item[skName]).startsWith(String(prefix)),
      );
    }
    results.sort((a, b) => {
      const left = String(a[skName] ?? "");
      const right = String(b[skName] ?? "");
      return ascending ? left.localeCompare(right) : right.localeCompare(left);
    });
    if (limit !== undefined) results = results.slice(0, limit);
    return results.map((item) => ({ ...item }));
  }

  private update(input: Record<string, unknown>): { Attributes: Item } {
    const key = input.Key as { pk: string; sk: string };
    const mapKey = this.key(key.pk, key.sk);
    const current = this.items.get(mapKey) ?? {};
    const values = (input.ExpressionAttributeValues ?? {}) as Record<string, number | string>;
    const names = (input.ExpressionAttributeNames ?? {}) as Record<string, string>;
    const periodName = names["#period"] ?? "period";

    const condition = input.ConditionExpression as string | undefined;
    if (condition) {
      const requestLimit = values[":requestLimit"];
      const maxExistingTokens = values[":maxExistingTokens"];
      const requestCount = Number(current.request_count ?? 0);
      const totalTokens = Number(current.total_tokens ?? 0);
      const requestLimitExceeded =
        requestLimit !== undefined && requestCount >= Number(requestLimit);
      const tokenLimitExceeded =
        maxExistingTokens !== undefined && totalTokens > Number(maxExistingTokens);
      if (requestLimitExceeded || tokenLimitExceeded) {
        throw new ConditionalCheckFailedException({
          message: "Conditional check failed",
          $metadata: {},
        });
      }
    }
    const updated: Item = {
      ...current,
      pk: key.pk,
      sk: key.sk,
      org_id: values[":org"],
      user_id: values[":user"],
      [periodName]: values[":period"],
      input_tokens: Number(current.input_tokens ?? 0) + Number(values[":input"] ?? 0),
      output_tokens: Number(current.output_tokens ?? 0) + Number(values[":output"] ?? 0),
      total_tokens: Number(current.total_tokens ?? 0) + Number(values[":total"] ?? 0),
      request_count: Number(current.request_count ?? 0) + Number(values[":one"] ?? 1),
    };
    this.items.set(mapKey, updated);
    return { Attributes: { ...updated } };
  }
}