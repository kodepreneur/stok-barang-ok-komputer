import { NextRequest, NextResponse } from "next/server";
import { createOpnameSession } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const sessions = workbook.stock_opname.map((op) => {
      const items = workbook.stock_opname_items.filter((i) => i.opname_id === op.id);
      const discrepancyCount = items.filter((i) => i.difference !== 0).length;
      return {
        ...op,
        item_count: items.length,
        discrepancy_count: discrepancyCount,
      };
    });

    return NextResponse.json({
      sessions,
      categories: workbook.categories.filter((c) => c.status === "Active"),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: [
        "STOCK_OPNAME",
        "STOCK_OPNAME_ITEMS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) =>
        createOpnameSession(workbook, body, ctx.user.email),
    });

    return NextResponse.json(
      { opname: result.opname, items: result.items, syncedAt },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
