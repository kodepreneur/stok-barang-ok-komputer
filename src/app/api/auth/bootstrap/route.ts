import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { DomainError } from "@/lib/server/inventory-engine";
import { handleApiError, provisionOrLoadNeonUser } from "@/lib/server/workspace-service";

export async function POST(request: NextRequest) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      throw new DomainError("Sesi Neon Auth belum aktif.", 401);
    }

    const body = (await request.json().catch(() => ({}))) as {
      storeName?: string;
      withSampleData?: boolean;
    };

    const provisioned = await provisionOrLoadNeonUser({
      authSub: session.user.id,
      email: session.user.email,
      name: session.user.name || session.user.email,
      avatar: session.user.image || "",
      storeName: body.storeName,
      withSampleData: body.withSampleData ?? true,
    });

    return NextResponse.json({
      user: provisioned.user,
      integration: provisioned.integration,
      isFirstTime: provisioned.isFirstTime,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
