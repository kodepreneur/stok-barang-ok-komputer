import { NextRequest, NextResponse } from "next/server";
import { DomainError, appendAuditLog } from "@/lib/server/inventory-engine";
import { seedSampleComputerInventory } from "@/lib/server/sheets-schema";
import { verifyAndRepairGoogleSchema } from "@/lib/server/spreadsheet-driver";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const { user, integration, workbook } = await readWorkspaceWorkbook();
    return NextResponse.json({
      user,
      integration,
      config: workbook.config,
      units: workbook.units.filter((u) => u.status === "Active"),
      audit_logs: workbook.audit_logs.slice(0, 25),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<{
      store_name: string;
      timezone: string;
      date_format: string;
      prefix_in: string;
      prefix_out: string;
      prefix_opname: string;
      default_min_stock: number;
      allow_negative_stock: boolean;
      default_unit_id: string;
      default_track_serial: boolean;
      stock_alert_enabled: boolean;
    }>;

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["_CONFIG", "AUDIT_LOGS"],
      mutate: (workbook, ctx) => {
        if (body.store_name !== undefined) {
          const name = body.store_name.trim();
          if (!name) throw new DomainError("Nama toko tidak boleh kosong.");
          workbook.config.store_name = name;
        }
        if (body.timezone) workbook.config.timezone = body.timezone;
        if (body.date_format) workbook.config.date_format = body.date_format;
        if (body.prefix_in) workbook.config.prefix_in = body.prefix_in.trim().toUpperCase();
        if (body.prefix_out) workbook.config.prefix_out = body.prefix_out.trim().toUpperCase();
        if (body.prefix_opname) {
          workbook.config.prefix_opname = body.prefix_opname.trim().toUpperCase();
        }
        if (body.default_min_stock !== undefined) {
          const min = Number(body.default_min_stock);
          if (!Number.isFinite(min) || min < 0) {
            throw new DomainError("Stok minimum default tidak boleh negatif.");
          }
          workbook.config.default_min_stock = min;
        }
        if (body.allow_negative_stock !== undefined) {
          workbook.config.allow_negative_stock = Boolean(body.allow_negative_stock);
        }
        if (body.default_unit_id) {
          workbook.config.default_unit_id = body.default_unit_id;
        }
        if (body.default_track_serial !== undefined) {
          workbook.config.default_track_serial = Boolean(body.default_track_serial);
        }
        if (body.stock_alert_enabled !== undefined) {
          workbook.config.stock_alert_enabled = Boolean(body.stock_alert_enabled);
        }

        appendAuditLog(workbook, {
          action: "SETTINGS_UPDATE",
          entity_type: "CONFIG",
          entity_id: "WORKSPACE",
          summary: "Memperbarui pengaturan toko dan inventaris",
          actor_email: ctx.user.email,
        });
        return workbook.config;
      },
    });

    return NextResponse.json({ config: result, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: "repair_schema" | "seed_sample";
    };

    if (body.action === "repair_schema") {
      const ctx = await readWorkspaceWorkbook();
      const repair = await verifyAndRepairGoogleSchema({
        db: ctx.db,
        env: ctx.env,
        integrationRow: ctx.integrationRow,
        userEmail: ctx.user.email,
        userSub: ctx.user.google_sub,
      });
      return NextResponse.json({
        ok: true,
        ...repair,
        message:
          repair.repairedSheets.length > 0
            ? `Worksheet yang hilang berhasil dipulihkan: ${repair.repairedSheets.join(", ")}`
            : "Struktur 15 worksheet spreadsheet valid dan sinkron.",
      });
    }

    if (body.action === "seed_sample") {
      const { syncedAt } = await mutateWorkspaceWorkbook({
        mutate: (workbook, ctx) => {
          if (workbook.products.some((p) => p.id === "prod-sample-001")) {
            throw new DomainError("Data contoh toko komputer sudah dimuat sebelumnya.");
          }
          seedSampleComputerInventory(workbook, ctx.user.email);
          appendAuditLog(workbook, {
            action: "SAMPLE_DATA_SEED",
            entity_type: "WORKSPACE",
            entity_id: ctx.user.google_sub,
            summary: "Memuat data contoh produk dan transaksi toko komputer",
            actor_email: ctx.user.email,
          });
          return true;
        },
      });
      return NextResponse.json({
        ok: true,
        syncedAt,
        message: "Data contoh toko komputer berhasil ditambahkan ke workspace.",
      });
    }

    throw new DomainError("Aksi pengaturan tidak dikenal.");
  } catch (err) {
    return handleApiError(err);
  }
}
