import { NextRequest, NextResponse } from "next/server";
import { DomainError, appendAuditLog } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const productCountMap = new Map<string, number>();
    for (const p of workbook.products) {
      if (!p.deleted_at) {
        productCountMap.set(p.unit_id, (productCountMap.get(p.unit_id) ?? 0) + 1);
      }
    }

    const units = workbook.units.map((u) => ({
      ...u,
      product_count: productCountMap.get(u.id) ?? 0,
    }));

    return NextResponse.json({ units });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      symbol?: string;
    };
    const name = String(body.name ?? "").trim();
    const symbol = String(body.symbol ?? name).trim();
    if (!name) throw new DomainError("Nama satuan wajib diisi.");

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["UNITS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        if (workbook.units.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
          throw new DomainError(`Satuan "${name}" sudah ada.`);
        }
        const now = new Date().toISOString();
        const unit = {
          id: `unit-${crypto.randomUUID().slice(0, 8)}`,
          name,
          symbol,
          status: "Active" as const,
          created_at: now,
          updated_at: now,
        };
        workbook.units.push(unit);
        appendAuditLog(workbook, {
          action: "UNIT_CREATE",
          entity_type: "UNIT",
          entity_id: unit.id,
          summary: `Menambah satuan "${unit.name}"`,
          actor_email: ctx.user.email,
        });
        return unit;
      },
    });

    return NextResponse.json({ unit: result, syncedAt }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      name?: string;
      symbol?: string;
      status?: "Active" | "Inactive";
    };
    if (!body.id) throw new DomainError("ID satuan wajib disertakan.");

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["UNITS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const unit = workbook.units.find((u) => u.id === body.id);
        if (!unit) throw new DomainError("Satuan tidak ditemukan.", 404);
        if (body.name !== undefined) {
          const trimmed = body.name.trim();
          if (!trimmed) throw new DomainError("Nama satuan tidak boleh kosong.");
          unit.name = trimmed;
        }
        if (body.symbol !== undefined) unit.symbol = body.symbol.trim();
        if (body.status === "Active" || body.status === "Inactive") unit.status = body.status;
        unit.updated_at = new Date().toISOString();
        appendAuditLog(workbook, {
          action: "UNIT_UPDATE",
          entity_type: "UNIT",
          entity_id: unit.id,
          summary: `Memperbarui satuan "${unit.name}"`,
          actor_email: ctx.user.email,
        });
        return unit;
      },
    });

    return NextResponse.json({ unit: result, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) throw new DomainError("ID satuan wajib disertakan.");

    const { syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["UNITS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const idx = workbook.units.findIndex((u) => u.id === id);
        if (idx === -1) throw new DomainError("Satuan tidak ditemukan.", 404);
        const usedCount = workbook.products.filter(
          (p) => !p.deleted_at && p.unit_id === id
        ).length;
        if (usedCount > 0) {
          throw new DomainError(
            `Satuan tidak dapat dihapus karena masih digunakan oleh ${usedCount} barang.`
          );
        }
        const [removed] = workbook.units.splice(idx, 1);
        appendAuditLog(workbook, {
          action: "UNIT_DELETE",
          entity_type: "UNIT",
          entity_id: id,
          summary: `Menghapus satuan "${removed.name}"`,
          actor_email: ctx.user.email,
        });
        return true;
      },
    });

    return NextResponse.json({ ok: true, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}
