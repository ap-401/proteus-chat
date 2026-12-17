import { hasRole, type Role } from "@/lib/auth/roles";

export interface Model {
  id: string;
  display_name: string;
  provider: string;
  available: boolean;
  /** Minimum application role allowed to use this model. */
  min_role: Role;
}

/** FR-007: users choose only available models. */
export function isModelAvailable(model: Model | null): model is Model {
  return Boolean(model && model.available);
}

/** True when the role is allowed to use the model. */
export function canUseModel(role: Role, model: Model): boolean {
  return hasRole(role, model.min_role);
}

export function toPublicModel(model: Model): Pick<Model, "id" | "display_name" | "provider"> {
  return {
    id: model.id,
    display_name: model.display_name,
    provider: model.provider,
  };
}