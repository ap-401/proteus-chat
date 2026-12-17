import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminUserGlobalSignOutCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
  type AttributeType,
  type UserType,
} from "@aws-sdk/client-cognito-identity-provider";
import { AppError } from "@/lib/errors";
import { awsSdkCredentials, requireCognitoUserPoolId } from "@/lib/aws-credentials";
import { config } from "@/lib/config";
import { COGNITO_GROUPS, MANAGED_COGNITO_GROUPS, roleFromGroups, type Role } from "./roles";

/**
 * Cognito management-plane abstraction.
 *
 * This is intentionally separate from the request authentication path. It is
 * invoked only by admin APIs after `requireAdmin()` has succeeded. The runtime
 * uses a Vercel-OIDC-assumed role; no static AWS credentials are required.
 */
export interface DirectoryUser {
  subject: string;
  username: string;
  email: string;
  displayName: string;
  role: Role | null;
  enabled: boolean;
  status: string;
}

export interface CreateDirectoryUserInput {
  email: string;
  displayName: string;
  role: Role;
}

export interface IdentityDirectory {
  listUsers(): Promise<DirectoryUser[]>;
  createUser(input: CreateDirectoryUserInput): Promise<DirectoryUser>;
  setRole(subject: string, role: Role): Promise<void>;
  setEnabled(subject: string, enabled: boolean): Promise<void>;
}

function attribute(attributes: AttributeType[] | undefined, name: string): string {
  return attributes?.find((item) => item.Name === name)?.Value ?? "";
}

function mapUser(user: UserType): DirectoryUser {
  const subject = attribute(user.Attributes, "sub") || user.Username || "";
  return {
    subject,
    username: user.Username ?? subject,
    email: attribute(user.Attributes, "email"),
    displayName: attribute(user.Attributes, "name") || attribute(user.Attributes, "email"),
    // ListUsers does not include groups; callers may enrich via listUsers().
    role: null,
    enabled: user.Enabled !== false,
    status: user.UserStatus ?? "UNKNOWN",
  };
}

export class CognitoIdentityDirectory implements IdentityDirectory {
  private readonly client: CognitoIdentityProviderClient;
  private readonly userPoolId: string;

  constructor() {
    this.userPoolId = requireCognitoUserPoolId();
    this.client = new CognitoIdentityProviderClient({
      region: config.AWS_REGION,
      credentials: awsSdkCredentials(),
    });
  }

  private async groupsFor(username: string): Promise<string[]> {
    const response = await this.client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: this.userPoolId,
        Username: username,
      }),
    );
    return (response.Groups ?? [])
      .map((group) => group.GroupName)
      .filter((name): name is string => typeof name === "string");
  }

  async listUsers(): Promise<DirectoryUser[]> {
    const users: DirectoryUser[] = [];
    let paginationToken: string | undefined;
    do {
      const response = await this.client.send(
        new ListUsersCommand({
          UserPoolId: this.userPoolId,
          Limit: 60,
          PaginationToken: paginationToken,
        }),
      );
      for (const user of response.Users ?? []) {
        const mapped = mapUser(user);
        // Group lookup is deliberately in the management plane only. It is
        // never part of request authentication.
        const groups = await this.groupsFor(mapped.username);
        users.push({ ...mapped, role: roleFromGroups(groups) });
      }
      paginationToken = response.PaginationToken;
    } while (paginationToken);
    return users;
  }

  async createUser(input: CreateDirectoryUserInput): Promise<DirectoryUser> {
    const response = await this.client.send(
      new AdminCreateUserCommand({
        UserPoolId: this.userPoolId,
        Username: input.email,
        UserAttributes: [
          { Name: "email", Value: input.email },
          { Name: "email_verified", Value: "true" },
          { Name: "name", Value: input.displayName },
        ],
        DesiredDeliveryMediums: ["EMAIL"],
      }),
    );
    const user = response.User;
    if (!user) {
      throw new AppError(
        502,
        "directory_error",
        "The identity provider did not return a user",
        false,
      );
    }
    const subject = attribute(user.Attributes, "sub");
    const mapped = mapUser(user);
    const created = { ...mapped, subject: subject || mapped.subject, role: input.role };
    await this.setRole(created.username, input.role);
    return created;
  }
  async setRole(subject: string, role: Role): Promise<void> {
    const username = await this.resolveUsername(subject);
    const current = await this.groupsFor(username);
    for (const groupName of MANAGED_COGNITO_GROUPS) {
      const shouldBeMember = groupName === COGNITO_GROUPS[role];
      const isMember = current.includes(groupName);
      if (shouldBeMember && !isMember) {
        await this.client.send(
          new AdminAddUserToGroupCommand({
            UserPoolId: this.userPoolId,
            Username: username,
            GroupName: groupName,
          }),
        );
      } else if (!shouldBeMember && isMember) {
        await this.client.send(
          new AdminRemoveUserFromGroupCommand({
            UserPoolId: this.userPoolId,
            Username: username,
            GroupName: groupName,
          }),
        );
      }
    }
  }

  async setEnabled(subject: string, enabled: boolean): Promise<void> {
    const username = await this.resolveUsername(subject);
    const Command = enabled ? AdminEnableUserCommand : AdminDisableUserCommand;
    await this.client.send(new Command({ UserPoolId: this.userPoolId, Username: username }));
    if (!enabled) {
      await this.client.send(
        new AdminUserGlobalSignOutCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      );
    }
  }

  /**
   * Accept either a Cognito username or a sub. Group/enable APIs require the
   * username; `AdminGetUser` resolves usernames and aliases, while the
   * ListUsers `sub` filter resolves raw subjects.
   */
  private async resolveUsername(subjectOrUsername: string): Promise<string> {
    try {
      const user = await this.client.send(
        new AdminGetUserCommand({
          UserPoolId: this.userPoolId,
          Username: subjectOrUsername,
        }),
      );
      if (user.Username) return user.Username;
    } catch {
      // Fall through to the sub lookup.
    }

    const response = await this.client.send(
      new ListUsersCommand({
        UserPoolId: this.userPoolId,
        Filter: `sub = "${subjectOrUsername}"`,
        Limit: 1,
      }),
    );
    const username = response.Users?.[0]?.Username;
    if (!username) {
      throw new AppError(404, "not_found", "Not available");
    }
    return username;
  }
}

/** In-memory implementation for tests and local dry runs. */
export class InMemoryIdentityDirectory implements IdentityDirectory {
  readonly users = new Map<string, DirectoryUser>();

  async listUsers(): Promise<DirectoryUser[]> {
    return [...this.users.values()].map((user) => ({ ...user }));
  }

  async createUser(input: CreateDirectoryUserInput): Promise<DirectoryUser> {
    const subject = `directory-${this.users.size + 1}`;
    const user: DirectoryUser = {
      subject,
      username: input.email,
      email: input.email,
      displayName: input.displayName,
      role: input.role,
      enabled: true,
      status: "CONFIRMED",
    };
    this.users.set(subject, user);
    return { ...user };
  }

  async setRole(subject: string, role: Role): Promise<void> {
    const user = this.users.get(subject);
    if (!user) throw new AppError(404, "not_found", "Not available");
    this.users.set(subject, { ...user, role });
  }

  async setEnabled(subject: string, enabled: boolean): Promise<void> {
    const user = this.users.get(subject);
    if (!user) throw new AppError(404, "not_found", "Not available");
    this.users.set(subject, { ...user, enabled });
  }
}

let defaultDirectory: IdentityDirectory | null = null;

export function getIdentityDirectory(): IdentityDirectory {
  if (!defaultDirectory) {
    defaultDirectory = new CognitoIdentityDirectory();
  }
  return defaultDirectory;
}

export function setIdentityDirectoryForTests(directory: IdentityDirectory | null): void {
  defaultDirectory = directory;
}