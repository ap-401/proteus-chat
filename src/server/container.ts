import { getAiGateway, type AiGateway } from "@/lib/ai-gateway";
import { getObjectStorage, type ObjectStorage } from "@/lib/storage";
import { getStore, type DataStore } from "@/server/db";
import { AdminService } from "./services/admin-service";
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
  audit: AuditService;
  chat: ChatService;
  conversations: ConversationService;
  branding: BrandingService;
  admin: AdminService;
}

export interface ContainerOverrides {
  store?: DataStore;
  gateway?: AiGateway;
  storage?: ObjectStorage;
}

const lazyStorage: ObjectStorage = {
  putObject: (key, body, contentType) => getObjectStorage().putObject(key, body, contentType),
  getObject: (key) => getObjectStorage().getObject(key),
};

export function createContainer(overrides: ContainerOverrides = {}): Container {
  const store = overrides.store ?? getStore();
  const gateway = overrides.gateway ?? getAiGateway();
  const storage = overrides.storage ?? lazyStorage;
  const audit = new AuditService(store);
  return {
    store,
    gateway,
    storage,
    audit,
    chat: new ChatService({ store, gateway, audit }),
    conversations: new ConversationService(store),
    branding: new BrandingService(store, storage, audit),
    admin: new AdminService(store, audit),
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