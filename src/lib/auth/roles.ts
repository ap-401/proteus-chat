/**
 * Application roles and their Cognito group mappings.
 *
 * Cognito is the source of truth for group membership. The groups are read
 * from the already-verified ID token at sign-in; no AWS SDK call is needed on
 * the request path.
 */
export const ROLES = ["user", "power_user", "admin"] as const;

export type Role = (typeof ROLES)[number];

export const COGNITO_GROUPS: Record<Role, string> = {
  admin: "Administrator",
  power_user: "PowerUser",
  user: "User",
};

/** Groups managed by this application; other Cognito groups are left alone. */
export const MANAGED_COGNITO_GROUPS = ["Administrator", "PowerUser", "User"] as const;

const ROLE_RANK: Record<Role, number> = {
  user: 0,
  power_user: 1,
  admin: 2,
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/**
 * Resolve a Cognito group list to the highest application role.
 *
 * Cognito group precedence only controls IAM role claims; it does not order
 * `cognito:groups` for application authorization. Users can belong to multiple
 * groups, so the mapping is deliberately explicit and deterministic.
 */
export function roleFromGroups(groups: readonly string[]): Role | null {
  if (groups.includes(COGNITO_GROUPS.admin)) return "admin";
  if (groups.includes(COGNITO_GROUPS.power_user)) return "power_user";
  if (groups.includes(COGNITO_GROUPS.user)) return "user";
  return null;
}

/** True when `actual` is at least as privileged as `required`. */
export function hasRole(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

export function roleLabel(role: Role): string {
  switch (role) {
    case "admin":
      return "Administrator";
    case "power_user":
      return "Power User";
    case "user":
      return "User";
  }
}