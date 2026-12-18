import { getAiGateway, type AiGateway } from "@/lib/ai-gateway";
import { getObjectStorage, type ObjectStorage } from "@/lib/storage";
import {
  getIdentityDirectory,
  type IdentityDirectory,
} from "@/lib/auth/directory";
import { getStore, type DataStore } from "@/server/db";
import { AdminService } from "./services/admin-service";
import { AttachmentService } from "./services/attachment-service";
import { AuditService } from "./services/audit-service";
import { BrandingService } from "./services/branding-service";
import { ChatService } from "./services/chat-service";
import { ConversationService } from "./services/conversation-service";

/**
 * Composition root. Production resolves RDS/S3/AI Gateway; tests inject
 * in-memory implementations through createContainer().
 */
export interface Container {
  store: DataStore;
  gateway: AiGateway;
  storage: ObjectStorage;
  directory: IdentityDirectory;
  audit: AuditService;
  attachments: AttachmentService;
  chat: ChatService;
  conversations: ConversationService;
  branding: BrandingService;
  admin: AdminService;
}

export interface ContainerOverrides {
  store?: DataStore;
  gateway?: AiGateway;
  storage?: ObjectStorage;
  directory?: IdentityDirectory;
}

const lazyStorage: ObjectStorage = {
  putObject: (key, body, contentType) => getObjectStorage().putObject(key, body, contentType),
  getObject: (key) => getObjectStorage().getObject(key),
};

// Lazy: constructing the Cognito SDK client requires COGNITO_USER_POOL_ID.
// Only admin user-management operations should resolve it.
const lazyDirectory: IdentityDirectory = {
  listUsers: () => getIdentityDirectory().listUsers(),
  createUser: (input) => getIdentityDirectory().createUser(input),
  setRole: (subject, role) => getIdentityDirectory().setRole(subject, role),
  setEnabled: (subject, enabled) => getIdentityDirectory().setEnabled(subject, enabled),
};

export function createContainer(overrides: ContainerOverrides = {}): Container {
  const store = overrides.store ?? getStore();
  const gateway = overrides.gateway ?? getAiGateway();
  const storage = overrides.storage ?? lazyStorage;
  const directory = overrides.directory ?? lazyDirectory;
  const audit = new AuditService(store);
  const attachments = new AttachmentService(store, storage);
  return {
    store,
    gateway,
    storage,
    directory,
    audit,
    attachments,
    chat: new ChatService({ store, gateway, audit, attachments }),
    conversations: new ConversationService(store),
    branding: new BrandingService(store, storage, audit),
    admin: new AdminService(store, audit, directory),
  };
}

let current: Container | null = null;

export function getContainer(): Container {
  if (!current) current = createContainer();
  return current;
}

export function setContainerForTests(container: Container | null): void {
  current = container;
}