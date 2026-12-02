import { NextResponse } from "next/server";
import {
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const ctx = await requireWorkspaceContext();
    return NextResponse.json({
      storage_mode: "neon_postgres",
      spreadsheet_id: String(ctx.integrationRow.spreadsheet_id),
      spreadsheet_name: String(ctx.integrationRow.spreadsheet_name),
      files: [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}
