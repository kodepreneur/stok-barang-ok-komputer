import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { DatabaseLike } from "@/lib/server/db";

const globalForS3 = globalThis as unknown as {
  __stokNeonS3?: S3Client;
};

export function getStorageBucket(): string {
  return process.env.NEON_STORAGE_BUCKET || "uploads";
}

export function isObjectStorageConfigured(): boolean {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      process.env.AWS_ENDPOINT_URL_S3
  );
}

export function getNeonS3Client(): S3Client {
  if (!isObjectStorageConfigured()) {
    throw new Error(
      "Neon Object Storage belum dikonfigurasi (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_ENDPOINT_URL_S3)."
    );
  }
  if (!globalForS3.__stokNeonS3) {
    globalForS3.__stokNeonS3 = new S3Client({
      forcePathStyle: true, // Wajib untuk Neon Object Storage
      region: process.env.AWS_REGION || "ap-southeast-1",
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
    });
  }
  return globalForS3.__stokNeonS3;
}

export interface StoredObjectMeta {
  id: string;
  user_id: string;
  bucket: string;
  object_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "file";
}

export async function uploadWorkspaceObject(params: {
  db: DatabaseLike;
  userId: string;
  folder: "products" | "backups" | "attachments";
  fileName: string;
  contentType: string;
  body: Uint8Array;
  entityType?: string;
  entityId?: string | null;
}): Promise<StoredObjectMeta & { proxyUrl: string; presignedUrl: string }> {
  const s3 = getNeonS3Client();
  const bucket = getStorageBucket();
  const safeName = sanitizeFileName(params.fileName);
  const objectKey = `workspaces/${params.userId}/${params.folder}/${crypto.randomUUID()}-${safeName}`;
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: params.body,
      ContentType: params.contentType,
    })
  );

  await params.db
    .prepare(
      `INSERT INTO storage_objects (id, user_id, bucket, object_key, file_name, content_type, size_bytes, entity_type, entity_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.userId,
      bucket,
      objectKey,
      params.fileName,
      params.contentType,
      params.body.byteLength,
      params.entityType || params.folder,
      params.entityId ?? null,
      now
    )
    .run();

  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: objectKey }),
    { expiresIn: 3600 }
  );

  return {
    id,
    user_id: params.userId,
    bucket,
    object_key: objectKey,
    file_name: params.fileName,
    content_type: params.contentType,
    size_bytes: params.body.byteLength,
    entity_type: params.entityType || params.folder,
    entity_id: params.entityId ?? null,
    created_at: now,
    proxyUrl: `/api/storage/object?key=${encodeURIComponent(objectKey)}`,
    presignedUrl,
  };
}

export async function getAuthorizedPresignedUrl(params: {
  db: DatabaseLike;
  userId: string;
  objectKey: string;
  expiresIn?: number;
}): Promise<{ presignedUrl: string; meta: StoredObjectMeta | null }> {
  const expectedPrefix = `workspaces/${params.userId}/`;
  const row = await params.db
    .prepare("SELECT * FROM storage_objects WHERE object_key = ? AND user_id = ?")
    .bind(params.objectKey, params.userId)
    .first<StoredObjectMeta>();

  if (!row && !params.objectKey.startsWith(expectedPrefix)) {
    throw new Error("Objek tidak ditemukan atau Anda tidak memiliki akses.");
  }

  const s3 = getNeonS3Client();
  const bucket = row?.bucket || getStorageBucket();
  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: params.objectKey }),
    { expiresIn: params.expiresIn ?? 3600 }
  );

  return { presignedUrl, meta: row };
}

export async function readAuthorizedObjectBytes(params: {
  db: DatabaseLike;
  userId: string;
  objectKey: string;
}): Promise<{ bytes: Uint8Array; contentType: string; fileName: string }> {
  const expectedPrefix = `workspaces/${params.userId}/`;
  const row = await params.db
    .prepare("SELECT * FROM storage_objects WHERE object_key = ? AND user_id = ?")
    .bind(params.objectKey, params.userId)
    .first<StoredObjectMeta>();

  if (!row && !params.objectKey.startsWith(expectedPrefix)) {
    throw new Error("Objek tidak ditemukan atau Anda tidak memiliki akses.");
  }

  const s3 = getNeonS3Client();
  const bucket = row?.bucket || getStorageBucket();
  const res = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: params.objectKey })
  );
  const bytes = (await res.Body?.transformToByteArray()) ?? new Uint8Array();
  return {
    bytes,
    contentType: row?.content_type || res.ContentType || "application/octet-stream",
    fileName: row?.file_name || params.objectKey.split("/").pop() || "file",
  };
}

export async function listWorkspaceObjects(params: {
  db: DatabaseLike;
  userId: string;
  entityType?: string;
}): Promise<StoredObjectMeta[]> {
  if (params.entityType) {
    const res = await params.db
      .prepare(
        "SELECT * FROM storage_objects WHERE user_id = ? AND entity_type = ? ORDER BY created_at DESC LIMIT 50"
      )
      .bind(params.userId, params.entityType)
      .all<StoredObjectMeta>();
    return res.results;
  }
  const res = await params.db
    .prepare(
      "SELECT * FROM storage_objects WHERE user_id = ? ORDER BY created_at DESC LIMIT 50"
    )
    .bind(params.userId)
    .all<StoredObjectMeta>();
  return res.results;
}

export async function checkObjectStorageHealth(): Promise<{
  ok: boolean;
  bucket: string;
  endpoint: string;
  objectCountSample?: number;
  error?: string;
}> {
  const bucket = getStorageBucket();
  const endpoint = process.env.AWS_ENDPOINT_URL_S3 || "";
  try {
    const s3 = getNeonS3Client();
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 5 })
    );
    return {
      ok: true,
      bucket,
      endpoint,
      objectCountSample: res.KeyCount ?? 0,
    };
  } catch (err) {
    return {
      ok: false,
      bucket,
      endpoint,
      error: err instanceof Error ? err.message : "Object storage check failed",
    };
  }
}
