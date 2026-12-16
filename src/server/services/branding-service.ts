import { randomUUID } from "node:crypto";
import type { ObjectStorage } from "@/lib/storage";
import type { DataStore } from "@/server/db/store";
import {
  isBrandComplete,
  neutralBrand,
  normalizeBrandInput,
  type BrandConfiguration,
} from "@/server/models/brand-configuration";
import type { AuditService } from "./audit-service";

export interface BrandInput {
  workspace_name?: unknown;
  logo_s3_key?: unknown;
  theme_tokens?: unknown;
}

export interface LogoUpload {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
}

export interface EffectiveBrand {
  brand: BrandConfiguration;
  /** True when the neutral default is being shown (missing/invalid config). */
  fallback: boolean;
}

/** White-label branding: configuration, never a code fork (Gate III). */
export class BrandingService {
  constructor(
    private readonly store: DataStore,
    private readonly storage: ObjectStorage,
    private readonly audit: AuditService,
  ) {}

  async getEffective(orgId: string): Promise<EffectiveBrand> {
    const stored = await this.store.getBrand(orgId);
    if (!isBrandComplete(stored)) {
      return { brand: neutralBrand(orgId), fallback: true };
    }
    return { brand: stored, fallback: false };
  }

  async apply(
    orgId: string,
    actorId: string,
    input: BrandInput,
    logo?: LogoUpload,
  ): Promise<{ brand: BrandConfiguration; fallback: boolean }> {
    const normalized = normalizeBrandInput(orgId, input, actorId);

    if (logo && logo.bytes.byteLength > 0) {
      const safeExtension = logo.extension.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const key = `brands/${orgId}/logo-${randomUUID()}${
        safeExtension ? `.${safeExtension}` : ""
      }`;
      await this.storage.putObject(key, logo.bytes, logo.contentType);
      normalized.brand.logo_s3_key = key;
    }

    const saved = await this.store.upsertBrand(normalized.brand);
    await this.audit.record({
      orgId,
      actorId,
      action: "brand_updated",
      resource: `brand:${orgId}`,
    });
    return { brand: saved, fallback: normalized.fallback };
  }

  async getLogo(orgId: string): Promise<{ body: Uint8Array; contentType: string } | null> {
    const stored = await this.store.getBrand(orgId);
    if (!stored?.logo_s3_key) return null;
    return this.storage.getObject(stored.logo_s3_key);
  }
}