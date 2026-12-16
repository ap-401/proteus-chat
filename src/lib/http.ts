import { ValidationError } from "@/lib/errors";

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("Request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

export function requireString(
  body: Record<string, unknown>,
  field: string,
  options: { maxLength?: number; allowEmpty?: boolean } = {},
): string {
  const value = body[field];
  if (typeof value !== "string") {
    throw new ValidationError(`Field '${field}' is required`);
  }
  const trimmed = options.allowEmpty ? value : value.trim();
  if (!options.allowEmpty && trimmed.length === 0) {
    throw new ValidationError(`Field '${field}' cannot be empty`);
  }
  if (options.maxLength && trimmed.length > options.maxLength) {
    throw new ValidationError(`Field '${field}' is too long`);
  }
  return trimmed;
}

export function optionalString(
  body: Record<string, unknown>,
  field: string,
): string | undefined {
  const value = body[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new ValidationError(`Field '${field}' must be a string`);
  }
  return value;
}