import { NextResponse } from "next/server";
import { appendAuditLog, buildJsonBackup } from "@/lib/server/inventory-engine";
import { handleApiError, mutateWorkspaceWorkbook } from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const fileName = `backup-stok-komputer-${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[:T]/g, "-")}.json`;

    const { result } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["BACKUP_LOGS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const backup = buildJsonBackup(workbook);
        const now = new Date().toISOString();
        workbook.backup_logs.unshift({
          id: crypto.randomUUID(),
          event_type: "BACKUP_JSON",
          file_name: fileName,
          record_summary: `${workbook.products.length} barang, ${workbook.stock_movements.length} mutasi`,
          status: "SUCCESS",
          actor_email: ctx.user.email,
          created_at: now,
        });
        appendAuditLog(workbook, {
          action: "BACKUP_JSON",
          entity_type: "BACKUP",
          entity_id: fileName,
          summary: `Mengunduh backup JSON lengkap (${fileName})`,
          actor_email: ctx.user.email,
        });
        return backup;
      },
    });

    return new NextResponse(JSON.stringify(result, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
