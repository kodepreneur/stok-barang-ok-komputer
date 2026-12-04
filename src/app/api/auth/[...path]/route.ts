import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

type RouteContext = { params: Promise<{ path: string[] }> };
type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

function withRegistrationDisabled(method: HttpMethod) {
  return async (request: Request, context: RouteContext): Promise<Response> => {
    const resolved = await context.params;
    const joined = (resolved.path ?? []).join("/").toLowerCase();
    if (joined === "sign-up" || joined.startsWith("sign-up/")) {
      return NextResponse.json(
        { error: "Pendaftaran akun baru dinonaktifkan." },
        { status: 403 }
      );
    }
    const handlers = auth.handler();
    return handlers[method](request, { params: Promise.resolve(resolved) });
  };
}

export const GET = withRegistrationDisabled("GET");
export const POST = withRegistrationDisabled("POST");
export const PUT = withRegistrationDisabled("PUT");
export const DELETE = withRegistrationDisabled("DELETE");
export const PATCH = withRegistrationDisabled("PATCH");
