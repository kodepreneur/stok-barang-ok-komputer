import { NextRequest, NextResponse } from "next/server";
import { reverseTransaction } from "@/lib/server/inventory-engine";
import { handleApiError, mutateWorkspaceWorkbook } from "@/lib/server/workspace-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { reason?: string };

    const { syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: [
        "STOCK_OUT",
        "PRODUCT_SERIALS",
        "STOCK_MOVEMENTS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) => {
        reverseTransaction(
          workbook,
          "OUT",
          id,
          body.reason || "Pembatalan transaksi barang keluar",
          ctx.user.email
        );
        return true;
      },
    });

    return NextResponse.json({
      ok: true,
      syncedAt,
      message: "Transaksi barang keluar dibatalkan melalui jurnal reversal.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
