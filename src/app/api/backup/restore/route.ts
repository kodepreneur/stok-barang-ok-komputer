import { NextRequest, NextResponse } from "next/server";
import {
  DomainError,
  applyBackupRestore,
  validateBackupPayload,
} from "@/lib/server/inventory-engine";
import { writeWorkbook } from "@/lib/server/spreadsheet-driver";
import {
  handleApiError,
  readWorkspaceWorkbook,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";
import { JsonBackupPayload } from "@/lib/types/inventory";

export async function GET() {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    return NextResponse.json({
      backup_logs: workbook.backup_logs.slice(0, 50),
      audit_logs: workbook.audit_logs.slice(0, 30),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: "validate" | "restore";
      payload?: unknown;
      fileName?: string;
      allowCrossAccountImport?: boolean;
    };

    if (body.action === "validate") {
      const { workbook } = await readWorkspaceWorkbook();
      const validation = validateBackupPayload(body.payload, workbook.config.owner_email);
      return NextResponse.json({ validation });
    }

    if (body.action === "restore") {
      const ctx = await requireWorkspaceContext();
      const { workbook } = await readWorkspaceWorkbook();
      const { restoredWorkbook, preRestoreBackup } = applyBackupRestore(
        workbook,
        body.payload as JsonBackupPayload,
        {
          allowCrossAccountImport: Boolean(body.allowCrossAccountImport),
          fileName: body.fileName,
        },
        ctx.user.email,
        ctx.workspaceId
      );

      const syncedAt = await writeWorkbook({
        db: ctx.db,
        env: ctx.env,
        integrationRow: ctx.integrationRow,
        workbook: restoredWorkbook,
      });

      await ctx.db
        .prepare(
          "UPDATE user_integrations SET spreadsheet_name = ?, last_synced_at = ?, updated_at = ? WHERE id = ?"
        )
        .bind(
          restoredWorkbook.config.store_name,
          syncedAt,
          syncedAt,
          String(ctx.integrationRow.id)
        )
        .run();

      return NextResponse.json({
        ok: true,
        syncedAt,
        preRestoreBackup,
        restoredCounts: {
          categories: restoredWorkbook.categories.length,
          units: restoredWorkbook.units.length,
          products: restoredWorkbook.products.length,
          stock_in: restoredWorkbook.stock_in.length,
          stock_out: restoredWorkbook.stock_out.length,
          stock_opname: restoredWorkbook.stock_opname.length,
          stock_movements: restoredWorkbook.stock_movements.length,
        },
        message: "Restore database berhasil dijalankan. Backup otomatis sebelum restore telah dibuat.",
      });
    }

    throw new DomainError("Aksi tidak dikenali. Gunakan validate atau restore.");
  } catch (err) {
    return handleApiError(err);
  }
}
