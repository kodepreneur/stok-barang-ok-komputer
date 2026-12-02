import { NextResponse } from "next/server";
import { functionBaseUrl } from "@neon/env";
import { getPostgresPool } from "@/lib/server/db";
import { checkObjectStorageHealth } from "@/lib/server/storage";
import {
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const ctx = await requireWorkspaceContext();

    // 1. Lakebase Postgres check
    let postgresOk = false;
    let postgresError: string | undefined;
    try {
      const pool = getPostgresPool();
      if (pool) {
        await pool.query("SELECT 1 AS ok");
        postgresOk = true;
      }
    } catch (err) {
      postgresError = err instanceof Error ? err.message : "Postgres error";
    }

    // 2. Neon Auth check (already verified by requireWorkspaceContext)
    const authStatus = {
      ok: true,
      baseUrl: process.env.NEON_AUTH_BASE_URL || "",
      userId: ctx.user.google_sub,
      email: ctx.user.email,
    };

    // 3. Neon Object Storage check
    const storageStatus = await checkObjectStorageHealth();

    // 4. Neon Functions check
    let functionStatus: {
      ok: boolean;
      url: string;
      details?: Record<string, unknown>;
      error?: string;
    };
    const fnUrl = functionBaseUrl("inventory");
    try {
      const res = await fetch(`${fnUrl}/health`, { cache: "no-store" });
      const details = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      functionStatus = {
        ok: res.ok && Boolean(details.ok),
        url: fnUrl,
        details,
      };
    } catch (err) {
      functionStatus = {
        ok: false,
        url: fnUrl,
        error: err instanceof Error ? err.message : "Function unreachable",
      };
    }

    return NextResponse.json({
      tenantMode: "single_tenant_single_branch",
      workspaceId: ctx.workspaceId,
      storeName: String(ctx.integrationRow.spreadsheet_name || "OK Computer"),
      branch: process.env.NEON_BRANCH || "production",
      branchId: process.env.NEON_BRANCH_ID || "",
      services: {
        postgres: { ok: postgresOk, error: postgresError },
        auth: authStatus,
        objectStorage: storageStatus,
        functions: functionStatus,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
