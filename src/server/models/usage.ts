import type { Role } from "@/lib/auth/roles";

/** Per-request AI usage, used for reports and role-based limits. */
export interface UsageRecord {
  id: string;
  org_id: string;
  user_id: string;
  conversation_id: string;
  message_id: string;
  model_id: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  latency_ms: number;
  period: string;
  created_at: string;
}

/** Atomic per-user/per-month aggregate for limit enforcement. */
export interface UsagePeriod {
  org_id: string;
  user_id: string;
  period: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  request_count: number;
}

export interface UsageLimits {
  /** Maximum AI requests per calendar month; null means unlimited. */
  monthlyRequests: number | null;
  /** Maximum total tokens per calendar month; null means unlimited. */
  monthlyTokens: number | null;
}

/**
 * Role-based limits. Defaults are deliberately permissive so the feature can
 * be enabled later without breaking existing users.
 */
const DEFAULT_LIMITS: Record<Role, UsageLimits> = {
  user: { monthlyRequests: null, monthlyTokens: null },
  power_user: { monthlyRequests: null, monthlyTokens: null },
  admin: { monthlyRequests: null, monthlyTokens: null },
};

export function usageLimitsFor(role: Role): UsageLimits {
  return { ...DEFAULT_LIMITS[role] };
}

export function currentPeriod(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}