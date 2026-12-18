/* eslint-disable no-console */
/**
 * Minimal structured logger with secret/PII redaction (Gate II).
 *
 * Only event metadata is logged. Values for sensitive keys (credentials,
 * tokens, email, message content) are replaced before emission.
 */

const REDACTED = "[redacted]";
const SENSITIVE_KEY =
  /(secret|token|password|authorization|cookie|api[-_]?key|email|content|assertion|credential)/i;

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

/**
 * Audit-safe error description: no stack, message payload, query strings, or
 * credentials. The gateway origin/path helps diagnose stale endpoints without
 * logging provider responses that may contain user data.
 */
export function describeError(error: unknown): {
  name: string;
  code?: string;
  statusCode?: number;
  endpoint?: string;
} {
  if (error instanceof Error) {
    const candidate = error as Error & {
      code?: string;
      statusCode?: number;
      url?: string;
    };
    let endpoint: string | undefined;
    if (candidate.url) {
      try {
        const url = new URL(candidate.url);
        endpoint = `${url.origin}${url.pathname}`;
      } catch {
        // Ignore malformed provider URLs rather than logging raw values.
      }
    }
    return {
      name: error.name,
      code: candidate.code,
      statusCode: candidate.statusCode,
      endpoint,
    };
  }
  return { name: "UnknownError" };
}
