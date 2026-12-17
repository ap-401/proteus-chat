import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { config } from "@/lib/config";
import { awsSdkCredentials } from "@/lib/aws-credentials";

/**
 * Blob storage for files/artifacts (brand logos). S3 remains in the
 * customer's cloud (Gate I); access happens server-side over the Secure
 * Compute boundary.
 */
export interface StoredObject {
  body: Uint8Array;
  contentType: string;
}

export interface ObjectStorage {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
}

export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  constructor(private readonly bucket: string) {
    this.client = new S3Client({
      region: config.AWS_REGION,
      credentials: awsSdkCredentials(),
    });
  }

  async putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getObject(key: string): Promise<StoredObject | null> {
    try {
      const response: GetObjectCommandOutput = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!response.Body) return null;
      const body = await response.Body.transformToByteArray();
      return {
        body,
        contentType: response.ContentType ?? "application/octet-stream",
      };
    } catch {
      return null;
    }
  }
}

export class InMemoryObjectStorage implements ObjectStorage {
  private objects = new Map<string, StoredObject>();

  async putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(key, { body, contentType });
  }

  async getObject(key: string): Promise<StoredObject | null> {
    return this.objects.get(key) ?? null;
  }
}

let defaultStorage: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (!defaultStorage) {
    if (!config.S3_BUCKET) {
      throw new Error("S3_BUCKET is not configured");
    }
    defaultStorage = new S3ObjectStorage(config.S3_BUCKET);
  }
  return defaultStorage;
}

export function setObjectStorageForTests(storage: ObjectStorage | null): void {
  defaultStorage = storage;
}