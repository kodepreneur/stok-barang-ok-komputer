import { NextResponse } from "next/server";
import { appendAuditLog, buildJsonBackup } from "@/lib/server/inventory-engine";
import {
  getAuthorizedPresignedUrl,
  listWorkspaceObjects,
  uploadWorkspaceObject,
} from "@/lib/server/storage";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const ctx = await requireWorkspaceContext();
    const objects = await listWorkspaceObjects({
      db: ctx.db,
      userId: ctx.workspaceId,
      entityType: "backup",
    });

    const backups = await Promise.all(
      objects.map(async (obj) => {
        const { presignedUrl } = await getAuthorizedPresignedUrl({
          db: ctx.db,
          userId: ctx.workspaceId,
          objectKey: obj.object_key,
        });
        return {
          ...obj,
          proxyUrl: `/api/storage/object?key=${encodeURIComponent(obj.object_key)}`,
          presignedUrl,
        };
      })
    );

    return NextResponse.json({ backups });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST() {
  try {
    const fileName = `cloud-backup-stok-${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[:T]/g, "-")}.json`;

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["BACKUP_LOGS", "AUDIT_LOGS", "_CONFIG"],
      mutate: async (workbook, ctx) => {
        const backup = buildJsonBackup(workbook);
        const bytes = new TextEncoder().encode(JSON.stringify(backup, null, 2));

        const uploaded = await uploadWorkspaceObject({
          db: ctx.db,
          userId: ctx.workspaceId,
          folder: "backups",
          fileName,
          contentType: "application/json",
          body: bytes,
          entityType: "backup",
          entityId: ctx.workspaceId,
        });

        const now = new Date().toISOString();
        workbook.backup_logs.unshift({
          id: crypto.randomUUID(),
          event_type: "BACKUP_JSON",
          file_name: fileName,
          record_summary: `Cloud Object Storage · ${workbook.products.length} barang, ${workbook.stock_movements.length} mutasi`,
          status: "SUCCESS",
          actor_email: ctx.user.email,
          created_at: now,
        });

        appendAuditLog(workbook, {
          action: "BACKUP_CLOUD_UPLOAD",
          entity_type: "BACKUP",
          entity_id: uploaded.object_key,
          summary: `Menyimpan backup JSON ke Neon Object Storage (${fileName})`,
          actor_email: ctx.user.email,
        });

        return uploaded;
      },
    });

    return NextResponse.json(
      {
        ok: true,
        syncedAt,
        backup: result,
        message: "Backup JSON berhasil disimpan ke Neon Object Storage.",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
