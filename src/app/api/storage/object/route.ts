import { NextRequest, NextResponse } from "next/server";
import { DomainError } from "@/lib/server/inventory-engine";
import {
  getAuthorizedPresignedUrl,
  readAuthorizedObjectBytes,
} from "@/lib/server/storage";
import {
  handleApiError,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireWorkspaceContext();
    const key = (request.nextUrl.searchParams.get("key") || "").trim();
    const mode = request.nextUrl.searchParams.get("mode") || "stream";

    if (!key) {
      throw new DomainError("Parameter key objek wajib disertakan.");
    }

    if (mode === "presign") {
      const { presignedUrl, meta } = await getAuthorizedPresignedUrl({
        db: ctx.db,
        userId: ctx.workspaceId,
        objectKey: key,
      });
      return NextResponse.json({ url: presignedUrl, meta });
    }

    const { bytes, contentType, fileName } = await readAuthorizedObjectBytes({
      db: ctx.db,
      userId: ctx.workspaceId,
      objectKey: key,
    });

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes("tidak memiliki akses")) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return handleApiError(err);
  }
}
