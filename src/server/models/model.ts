export interface Model {
  id: string;
  display_name: string;
  provider: string;
  available: boolean;
}

/** FR-007: users choose only available models. */
export function isModelAvailable(model: Model | null): model is Model {
  return Boolean(model && model.available);
}

export function toPublicModel(model: Model): Pick<Model, "id" | "display_name" | "provider"> {
  return {
    id: model.id,
    display_name: model.display_name,
    provider: model.provider,
  };
}