import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { SESSION_COOKIE_NAME } from "@/lib/server/workspace-service";

export async function POST() {
  try {
    await auth.signOut();
  } catch {
    // Ignore upstream errors during logout and always clear local cookie state
  }
  const response = NextResponse.json({ ok: true, message: "Berhasil keluar dari akun." });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
