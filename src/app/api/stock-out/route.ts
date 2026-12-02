import { NextRequest, NextResponse } from "next/server";
import { createOutgoingTransaction } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const productMap = new Map(workbook.products.map((p) => [p.id, p]));
    const unitMap = new Map(workbook.units.map((u) => [u.id, u.name]));

    const transactions = workbook.stock_out.map((header) => {
      const items = workbook.stock_out_items
        .filter((i) => i.stock_out_id === header.id)
        .map((item) => {
          const prod = productMap.get(item.product_id);
          return {
            ...item,
            product_name: prod?.name ?? "Barang",
            product_sku: prod?.sku ?? "-",
            unit_name: prod ? unitMap.get(prod.unit_id) ?? "Pcs" : "Pcs",
          };
        });
      const total_quantity = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
      return { ...header, items, total_quantity };
    });

    // Also include available IN_STOCK serials grouped by product for quick UI picking
    const availableSerials: Record<string, string[]> = {};
    for (const s of workbook.product_serials) {
      if (s.status === "IN_STOCK") {
        if (!availableSerials[s.product_id]) availableSerials[s.product_id] = [];
        availableSerials[s.product_id].push(s.serial_number);
      }
    }

    return NextResponse.json({ transactions, availableSerials });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const idempotencyKey =
      request.headers.get("Idempotency-Key") || body.idempotency_key || null;

    const { result, syncedAt, replayed } = await mutateWorkspaceWorkbook({
      idempotencyKey,
      worksheetsToUpdate: [
        "STOCK_OUT",
        "STOCK_OUT_ITEMS",
        "PRODUCT_SERIALS",
        "STOCK_MOVEMENTS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) =>
        createOutgoingTransaction(workbook, body, ctx.user.email),
    });

    return NextResponse.json(
      { transaction: result, syncedAt, replayed },
      { status: replayed ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
