import { NextRequest, NextResponse } from "next/server";
import { DomainError } from "@/lib/server/inventory-engine";
import { uploadWorkspaceObject } from "@/lib/server/storage";
import {
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireWorkspaceContext();
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new DomainError("File gambar tidak ditemukan pada permintaan.");
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      throw new DomainError(
        "Format gambar tidak didukung. Gunakan PNG, JPG, WebP, atau GIF."
      );
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new DomainError("Ukuran gambar harus antara 1 byte hingga 5 MB.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const entityIdRaw = formData.get("entityId");
    const entityId = typeof entityIdRaw === "string" && entityIdRaw ? entityIdRaw : null;

    const uploaded = await uploadWorkspaceObject({
      db: ctx.db,
      userId: ctx.workspaceId,
      folder: "products",
      fileName: file.name || "product-image.png",
      contentType: file.type,
      body: bytes,
      entityType: "product",
      entityId,
    });

    return NextResponse.json(
      {
        id: uploaded.id,
        key: uploaded.object_key,
        bucket: uploaded.bucket,
        url: uploaded.proxyUrl,
        presignedUrl: uploaded.presignedUrl,
        fileName: uploaded.file_name,
        contentType: uploaded.content_type,
        sizeBytes: uploaded.size_bytes,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
