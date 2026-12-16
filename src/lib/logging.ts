/* eslint-disable no-console */
/**
 * Minimal structured logger with secret/PII redaction (Gate II).
 *
 * Only event metadata is logged. Values for sensitive keys (credentials,
 * tokens, email, message content) are replaced before emission.
 */

const REDACTED = "[redacted]";
const SENSITIVE_KEY = /(secret|token|password|authorization|cookie|api[-_]?key|email|content|assertion|credential)/i;

export type LogFields = Record<string, unknown>;

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY.test(key)) return REDACTED;
  if (Array.isArray(value)) return value.map((v) => redactValue(key, v));
  if (value && typeof value === "object") return redact(value as LogFields);
  return value;
}

export function redact(fields: LogFields): LogFields {
  const out: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = redactValue(key, value);
  }
  return out;
}

function emit(level: "info" | "warn" | "error", event: string, fields: LogFields = {}): void {
  const entry = {
    level,
    event,
    time: new Date().toISOString(),
    ...redact(fields),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: LogFields) => emit("info", event, fields),
  warn: (event: string, fields?: LogFields) => emit("warn", event, fields),
  error: (event: string, fields?: LogFields) => emit("error", event, fields),
};

/** Audit-safe error description: no stack, no message payload. */
export function describeError(error: unknown): { name: string; code?: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      code: (error as { code?: string }).code,
    };
  }
  return { name: "UnknownError" };
}