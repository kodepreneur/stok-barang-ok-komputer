import { NextResponse } from "next/server";
import { appendAuditLog } from "@/lib/server/inventory-engine";
import { handleApiError, mutateWorkspaceWorkbook } from "@/lib/server/workspace-service";
import { generateWorkbookXlsx } from "@/lib/server/xlsx-exporter";

export async function GET() {
  try {
    const fileName = `inventaris-toko-komputer-${new Date().toISOString().slice(0, 10)}.xlsx`;

    const { result } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["BACKUP_LOGS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const bytes = generateWorkbookXlsx(workbook);
        const now = new Date().toISOString();
        workbook.backup_logs.unshift({
          id: crypto.randomUUID(),
          event_type: "EXPORT_XLSX",
          file_name: fileName,
          record_summary: `${workbook.products.length} barang, ${workbook.stock_movements.length} mutasi`,
          status: "SUCCESS",
          actor_email: ctx.user.email,
          created_at: now,
        });
        appendAuditLog(workbook, {
          action: "EXPORT_XLSX",
          entity_type: "BACKUP",
          entity_id: fileName,
          summary: `Mengekspor data inventaris ke Excel (${fileName})`,
          actor_email: ctx.user.email,
        });
        return bytes;
      },
    });

    return new NextResponse(Buffer.from(result), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
