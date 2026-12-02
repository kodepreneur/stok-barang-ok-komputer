import { NextResponse } from "next/server";
import {
  getSessionPayload,
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const session = await getSessionPayload();
    if (!session) {
      return NextResponse.json({
        authenticated: false,
        neonAuthEnabled: true,
        googleOAuthEnabled: false,
      });
    }

    const ctx = await requireWorkspaceContext();
    return NextResponse.json({
      authenticated: true,
      neonAuthEnabled: true,
      googleOAuthEnabled: false,
      user: ctx.user,
      integration: {
        id: String(ctx.integrationRow.id),
        user_id: String(ctx.integrationRow.user_id),
        provider: String(ctx.integrationRow.provider || "neon_postgres"),
        spreadsheet_id: String(ctx.integrationRow.spreadsheet_id),
        spreadsheet_name: String(ctx.integrationRow.spreadsheet_name),
        storage_mode: "neon_postgres",
        last_synced_at: ctx.integrationRow.last_synced_at
          ? String(ctx.integrationRow.last_synced_at)
          : null,
      },
    });
  } catch (err) {
    if (err instanceof Error && (err as { status?: number }).status === 401) {
      return NextResponse.json({
        authenticated: false,
        neonAuthEnabled: true,
        googleOAuthEnabled: false,
      });
    }
    return handleApiError(err);
  }
}
