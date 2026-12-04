import { NextRequest, NextResponse } from "next/server";
import {
  computeProductBalances,
  upsertProduct,
} from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET(request: NextRequest) {
  try {
    const { workbook, integration } = await readWorkspaceWorkbook();
    const search = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const categoryId = request.nextUrl.searchParams.get("category_id") || "";
    const conditionFilter = request.nextUrl.searchParams.get("condition") || "";
    const stockFilter = request.nextUrl.searchParams.get("stock_status") || "";
    const statusFilter = request.nextUrl.searchParams.get("status") || "";

    let products = computeProductBalances(workbook).filter((p) => !p.deleted_at);

    if (search) {
      products = products.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.barcode.toLowerCase().includes(search) ||
          p.brand.toLowerCase().includes(search) ||
          p.model.toLowerCase().includes(search)
      );
    }

    if (categoryId) {
      products = products.filter((p) => p.category_id === categoryId);
    }

    if (conditionFilter === "Baru" || conditionFilter === "Second") {
      products = products.filter((p) => p.condition === conditionFilter);
    }

    if (stockFilter === "low") {
      products = products.filter((p) => p.stock_status === "Stok Menipis");
    } else if (stockFilter === "out") {
      products = products.filter((p) => p.stock_status === "Stok Habis");
    } else if (stockFilter === "safe") {
      products = products.filter((p) => p.stock_status === "Stok Aman");
    }

    if (statusFilter === "Active" || statusFilter === "Inactive") {
      products = products.filter((p) => p.status === statusFilter);
    }

    return NextResponse.json({
      products,
      categories: workbook.categories,
      units: workbook.units,
      config: workbook.config,
      integration,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["PRODUCTS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => upsertProduct(workbook, body, ctx.user.email),
    });
    return NextResponse.json({ product: result, syncedAt }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
