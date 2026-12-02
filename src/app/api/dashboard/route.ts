import { NextRequest, NextResponse } from "next/server";
import { functionBaseUrl } from "@neon/env";
import { DomainError } from "@/lib/server/inventory-engine";
import {
  getNeonAuthBearerToken,
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET(request: NextRequest) {
  try {
    await requireWorkspaceContext();

    const token = await getNeonAuthBearerToken();
    if (!token) {
      throw new DomainError(
        "Token otorisasi Neon Auth tidak tersedia. Silakan masuk ulang.",
        401
      );
    }

    const baseUrl = functionBaseUrl("inventory");
    const targetUrl = new URL(`${baseUrl}/api/dashboard`);
    const period = request.nextUrl.searchParams.get("period");
    const start = request.nextUrl.searchParams.get("start");
    const end = request.nextUrl.searchParams.get("end");
    if (period) targetUrl.searchParams.set("period", period);
    if (start) targetUrl.searchParams.set("start", start);
    if (end) targetUrl.searchParams.set("end", end);

    const res = await fetch(targetUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new DomainError(
        String(
          data.error ||
            `Neon Function /api/dashboard gagal (${res.status}).`
        ),
        res.status
      );
    }

    return NextResponse.json({
      ...data,
      functionUrl: baseUrl,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
