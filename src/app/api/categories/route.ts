import { NextRequest, NextResponse } from "next/server";
import { DomainError, appendAuditLog } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET(request: NextRequest) {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();

    const productCountMap = new Map<string, number>();
    for (const p of workbook.products) {
      if (!p.deleted_at) {
        productCountMap.set(p.category_id, (productCountMap.get(p.category_id) ?? 0) + 1);
      }
    }

    let categories = workbook.categories.map((c) => ({
      ...c,
      product_count: productCountMap.get(c.id) ?? 0,
    }));

    if (q) {
      categories = categories.filter(
        (c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
      );
    }

    return NextResponse.json({ categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      description?: string;
      status?: "Active" | "Inactive";
    };
    const name = String(body.name ?? "").trim();
    if (!name) throw new DomainError("Nama kategori wajib diisi.");

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["CATEGORIES", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const exists = workbook.categories.some(
          (c) => c.name.toLowerCase() === name.toLowerCase()
        );
        if (exists) throw new DomainError(`Kategori "${name}" sudah ada.`);

        const now = new Date().toISOString();
        const cat = {
          id: `cat-${crypto.randomUUID().slice(0, 8)}`,
          name,
          description: String(body.description ?? "").trim(),
          status: body.status === "Inactive" ? ("Inactive" as const) : ("Active" as const),
          created_at: now,
          updated_at: now,
        };
        workbook.categories.push(cat);
        appendAuditLog(workbook, {
          action: "CATEGORY_CREATE",
          entity_type: "CATEGORY",
          entity_id: cat.id,
          summary: `Menambah kategori "${cat.name}"`,
          actor_email: ctx.user.email,
        });
        return cat;
      },
    });

    return NextResponse.json({ category: result, syncedAt }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      name?: string;
      description?: string;
      status?: "Active" | "Inactive";
    };
    if (!body.id) throw new DomainError("ID kategori wajib disertakan.");

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["CATEGORIES", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const cat = workbook.categories.find((c) => c.id === body.id);
        if (!cat) throw new DomainError("Kategori tidak ditemukan.", 404);

        if (body.name !== undefined) {
          const trimmed = body.name.trim();
          if (!trimmed) throw new DomainError("Nama kategori tidak boleh kosong.");
          const dup = workbook.categories.some(
            (c) => c.id !== cat.id && c.name.toLowerCase() === trimmed.toLowerCase()
          );
          if (dup) throw new DomainError(`Kategori "${trimmed}" sudah digunakan.`);
          cat.name = trimmed;
        }
        if (body.description !== undefined) cat.description = body.description.trim();
        if (body.status === "Active" || body.status === "Inactive") cat.status = body.status;
        cat.updated_at = new Date().toISOString();

        appendAuditLog(workbook, {
          action: "CATEGORY_UPDATE",
          entity_type: "CATEGORY",
          entity_id: cat.id,
          summary: `Memperbarui kategori "${cat.name}" (${cat.status})`,
          actor_email: ctx.user.email,
        });
        return cat;
      },
    });

    return NextResponse.json({ category: result, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) throw new DomainError("ID kategori wajib disertakan.");

    const { syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["CATEGORIES", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        const idx = workbook.categories.findIndex((c) => c.id === id);
        if (idx === -1) throw new DomainError("Kategori tidak ditemukan.", 404);
        const usedCount = workbook.products.filter(
          (p) => !p.deleted_at && p.category_id === id
        ).length;
        if (usedCount > 0) {
          throw new DomainError(
            `Kategori tidak dapat dihapus karena masih digunakan oleh ${usedCount} barang.`
          );
        }
        const [removed] = workbook.categories.splice(idx, 1);
        appendAuditLog(workbook, {
          action: "CATEGORY_DELETE",
          entity_type: "CATEGORY",
          entity_id: id,
          summary: `Menghapus kategori "${removed.name}"`,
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
